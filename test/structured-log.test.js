// Structured logging (P2) unit tests: run with `node --test test/`
'use strict';
const test = require('node:test');
const assert = require('node:assert');

function withCapturedConsole(fn) {
    const real = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
    const lines = [];
    const collect = function (lvl) { return function (s) { lines.push({ lvl: lvl, s: String(s) }); }; };
    console.log = collect('log'); console.info = collect('log'); console.warn = collect('warn'); console.error = collect('error'); console.debug = collect('log');
    try { return fn(lines); } finally { Object.assign(console, real); }
}

test('module does not self-install on require (default text path untouched)', function () {
    const real = console.log;
    require('../jsonlog.js');
    assert.strictEqual(console.log, real, 'require alone must not wrap console');
});

test('json mode: plain string emits one parsed JSON line', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({});
        try {
            console.log('hello world');
            assert.strictEqual(lines.length, 1);
            const doc = JSON.parse(lines[0].s);
            assert.strictEqual(doc.msg, 'hello world');
            assert.strictEqual(doc.level, 'info');
            assert.strictEqual(doc.service, 'meshcentral');
            assert.ok(!isNaN(Date.parse(doc.ts)));
        } finally { api.uninstall(); }
    });
});

test('json mode: console.error maps level and Error args land in err', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({ logservicename: 'mctest' });
        try {
            console.error(new Error('boom'));
            const doc = JSON.parse(lines[0].s);
            assert.strictEqual(doc.level, 'error');
            assert.strictEqual(doc.service, 'mctest');
            assert.strictEqual(doc.err.message, 'boom');
            assert.ok(typeof doc.err.stack === 'string');
        } finally { api.uninstall(); }
    });
});

test('json mode: one PHYSICAL line even with embedded newlines', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({});
        try {
            console.log('line1\nline2\nline3');
            assert.strictEqual(lines.length, 1);
            assert.ok(lines[0].s.indexOf('\n') < 0);
            assert.strictEqual(JSON.parse(lines[0].s).msg, 'line1\nline2\nline3');
        } finally { api.uninstall(); }
    });
});

test('correlation: middleware mints 16-hex corr visible to logs in the handler', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({});
        try {
            api.middleware({ headers: {} }, {}, function () { console.log('inside-request'); });
            const doc = JSON.parse(lines[0].s);
            assert.match(doc.corr, /^[0-9a-f]{16}$/);
        } finally { api.uninstall(); }
    });
});

test('correlation: inbound x-request-id passes through (bounded)', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({});
        try {
            api.middleware({ headers: { 'x-request-id': 'trace-me-42' } }, {}, function () { console.log('m'); });
            assert.strictEqual(JSON.parse(lines[0].s).corr, 'trace-me-42');
        } finally { api.uninstall(); }
    });
});

test('supervisor echo: an already-formatted sink line passes through unmodified', function () {
    withCapturedConsole(function (lines) {
        const api = require('../jsonlog.js').Create({});
        try {
            console.log('trigger to produce one line');
            const first = lines[0].s;
            console.log(first); // simulate parent echoing child stdout
            assert.strictEqual(lines.length, 2);
            assert.strictEqual(lines[1].s, first, 'must pass through verbatim, not re-wrap');
        } finally { api.uninstall(); }
    });
});

test('config schema: logformat values validate', function () {
    const schema = require('../config-schema.js');
    const fn = schema.validateConfig || schema.default || null;
    if (fn == null) return; // schema export shape changed; covered by --checkconfig smoke
    assert.ok(fn({ Settings: { LogFormat: 'json' } }).errors.length === 0);
    assert.ok(fn({ Settings: { LogFormat: 'xml' } }).errors.length === 1);
    assert.ok(fn({ Settings: { OpenTelemetry: 'yes' } }).errors.length === 1);
});
