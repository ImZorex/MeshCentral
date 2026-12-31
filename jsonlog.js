/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — P2 structured logging.

JSON-lines console sink with request-correlation ids and optional OpenTelemetry
trace attachment. Behavior law: with Settings.LogFormat unset (or 'text') this
module is NEVER loaded — the default text logging path stays byte-for-byte
unchanged. When LogFormat=='json' it wraps the console methods once at startup;
all existing call sites (console.log/info/warn/error) flow through unmodified.

Config (Settings block, case-insensitive):
  LogFormat: 'json'      one JSON document per physical stdout line
  LogServiceName         optional 'service' field value (default 'meshcentral')
  OpenTelemetry: true    optional; attaches trace/span ids from @opentelemetry/api
                         IF that package is installed. Absent = warn-once, no-op.
                         No dependency is added to package.json (pure-JS optional).

Correlation: every HTTP request gets an 8-byte hex id in an AsyncLocalStorage
context; JSON lines emitted synchronously or asynchronously within that request
carry {corr}. No response headers are added or removed in any mode.
*/

'use strict';

const util = require('util');

let singleton = null;
module.exports.Create = function (settings, parentLogger) {
    if (singleton != null) return singleton;  // install is process-level; second call (config reload / re-entry) reuses
    const api = { store: null, middleware: null, otelActive: false };
    let ALS;
    try { ALS = require('node:async_hooks').AsyncLocalStorage; } catch (ex) { ALS = null; }
    if (ALS != null) { api.store = new ALS(); }

    // Optional OpenTelemetry API (never required to be installed)
    let otel = null;
    if (settings.opentelemetry === true) {
        try { otel = require('@opentelemetry/api'); api.otelActive = true; }
        catch (ex) { console.warn('Structured logging: Settings.OpenTelemetry is on but @opentelemetry/api is not installed, traces disabled.'); }
    }

    const serviceName = (typeof settings.servicename == 'string' && settings.servicename.length > 0) ? settings.servicename : ((typeof settings.logservicename == 'string' && settings.logservicename.length > 0) ? settings.logservicename : 'meshcentral');

    // Grab the originals before any wrapping
    const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
    api.originals = orig;

    function fmtArg(a) {
        if (typeof a === 'string') return a;
        if (a instanceof Error) return { name: a.name, message: a.message, stack: a.stack };
        if (Buffer.isBuffer(a)) return { buffer: a.length, hex: a.slice(0, 32).toString('hex') };
        return a;
    }

    function looksLikeSinkLine(s) {
        // Supervisor echo: meshcentral.js pipes the re-exec'd child's stdout through console.log.
        // A line already in sink format must pass through verbatim, never re-wrapped.
        return typeof s === 'string' && s.length > 20 && s[0] === '{' && s.indexOf('"ts":"') >= 0 && s.indexOf('"level":"') >= 0 && s.indexOf('"service":"') >= 0;
    }

    function emit(level, args) {
        if (args.length === 1 && typeof args[0] === 'string' && looksLikeSinkLine(args[0])) { orig.log(args[0]); return; }
        const line = { ts: new Date().toISOString(), level: level, service: serviceName };
        let msgParts = [];
        for (const a of args) {
            const f = fmtArg(a);
            if (typeof f === 'string') { msgParts.push(f); }
            else if (f && typeof f === 'object') {
                // A plain object argument is structured data: fold it in under 'data'
                if (f.name != null && f.message != null && f.stack != null) { line.err = f; }
                else { line.data = Object.assign(line.data || {}, (Object.getPrototypeOf(f) === Object.prototype) ? f : { value: util.inspect(f, { depth: 2, breakLength: 0 }) }); }
            }
            else { msgParts.push(util.inspect(f)); }
        }
        if (msgParts.length > 0) line.msg = msgParts.join(' ');
        if (api.store != null) { const ctx = api.store.getStore(); if (ctx != null) { if (ctx.corr != null) line.corr = ctx.corr; } }
        if (otel != null) {
            const span = otel.trace.getSpan(otel.context.active());
            if (span != null) { const sc = span.spanContext(); if (sc != null) { line.trace = sc.traceId; line.span = sc.spanId; } }
        }
        // One physical line: JSON.stringify escapes all newlines
        const out = JSON.stringify(line);
        if (level === 'error') orig.error(out); else if (level === 'warn') orig.warn(out); else orig.log(out);
    }

    // Install the sink
    console.log = function () { emit('info', arguments); };
    console.info = function () { emit('info', arguments); };
    console.debug = function () { emit('debug', arguments); };
    console.warn = function () { emit('warn', arguments); };
    console.error = function () { emit('error', arguments); };

    // HTTP request-context middleware: mint corr id, run handler inside ALS.
    api.middleware = function (req, res, next) {
        if (api.store == null) return next();
        let corr = (typeof req.headers['x-request-id'] == 'string') ? req.headers['x-request-id'].slice(0, 64) : null;
        if (corr == null) { try { corr = require('crypto').randomBytes(8).toString('hex'); } catch (ex) { corr = null; } }
        api.store.run({ corr: corr }, next);
    };

    // Optional span start per request when OTel api is present
    if (otel != null) {
        const tracer = otel.trace.getTracer('meshcentral');
        const inner = api.middleware;
        api.middleware = function (req, res, next) {
            tracer.startActiveSpan(req.method + ' ' + (req.path || '/'), { kind: otel.SpanKind.SERVER }, function (span) {
                const n = next; next = function (err) { if (span != null) span.end(); return n(err); };
                inner(req, res, next);
            });
        };
    }

    api.uninstall = function () { console.log = orig.log; console.info = orig.info; console.warn = orig.warn; console.error = orig.error; console.debug = orig.debug; singleton = null; };
    singleton = api;
    return api;
};
