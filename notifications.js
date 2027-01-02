/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — P4 notification hooks, slice 1: server event -> HTTP webhook fan-out.

HUB: created once by meshcentral.js when Settings.Webhooks exists; a single emit() call
inside DispatchEvent (the one true server-event chokepoint) feeds every hook. Default-off
per hook (Enabled:false unless explicitly set true) and strict no-op when nothing is
configured — existing event behavior is bit-identical.

HOOKS (types): generic (JSON event as-is), slack (Blocks kit mrkdwn), teams (MessageCard).
Transport: node:https only (no new deps). HTTP targets rejected unless AllowInsecureLocal
is set on that hook (lab escape hatch; boot warning). Secrets (config tokens) never appear
in payloads or logs — host-only in our own audit lines.

Slices 2+ (per design pass): HMAC signature headers, richer retry, meshctrl test command,
server-level Telegram/Discord/push fan-out, SPA admin UI.
*/

'use strict';

const https = require('https');
const http = require('http');
const crypto = require('crypto');
const urlmod = require('url');

module.exports.Create = function (parent, options, transport) {
    // options: normalized hooks array. transport(sendReq override) exists for unit tests.
    const api = { hooks: [], sent: 0, failed: 0, disabled: 0, queueMax: (options && options.queuesize) || 64 };
    const hooks = (options && Array.isArray(options.hooks)) ? options.hooks : (Array.isArray(options) ? options : []);

    function logline(level, msg) { try { if (parent && typeof parent.debug == 'function') parent.debug('webhook', level, msg); } catch (ex) { /* never break events */ } }
    function audit(hook, action, detail) {
        hook.auditCount = (hook.auditCount || 0) + 1;
        logline(action, hook.name + (detail ? (': ' + detail) : ''));
        // S2: persisted audit line (etype 'webhook') — recursion-guarded inside emit(). 'sent' rows
        // batch by default (only first success after a failure) unless AuditSent:true per hook.
        if (action === 'sent') {
            if (!hook.auditSent && hook.lastOk) return;
            hook.lastOk = true;
        } else { hook.lastOk = false; }
        try {
            if (typeof parent.DispatchEvent == 'function') parent.DispatchEvent(['*', 'server'], api, { etype: 'webhook', action: action, hook: hook.name, host: hook.host ? hook.host : undefined, msg: hook.name + ': ' + action + (detail ? (' — ' + detail) : ''), nolog: (action === 'sent' && !hook.auditSent) ? 1 : undefined });
        } catch (ex) { logline('error', 'audit: ' + (ex.message || ex)); }
    }

    for (const raw of hooks) {
        const src = {}; for (const k in raw) src[k.toLowerCase()] = raw[k];   // author casing tolerance (config elements are not key-lowered by the loader)
        const hook = {
            name: (typeof src.name == 'string' && src.name.length > 0) ? src.name : ('hook' + api.hooks.length),
            type: (['generic', 'slack', 'teams', 'email', 'msg', 'push'].indexOf(src.type) >= 0) ? src.type : 'generic',
            url: null, enabled: (src.enabled === true), disabled: false, failCount: 0,
            events: Array.isArray(src.events) ? src.events : null,   // null = all; entries: 'node', 'user', 'authok', 'authfail', action names, wildcards 'node:*' unsupported in S1
            secret: (typeof src.secret == 'string' && src.secret.length > 0 && src.secret != '__SECRETCARRY__') ? src.secret : null, auditSent: (src.auditsent === true),
            recipients: Array.isArray(src.recipients) ? src.recipients : null, to: (typeof src.to == 'string') ? src.to : null, subject: (typeof src.subject == 'string') ? src.subject : null, icon: (typeof src.icon == 'number') ? src.icon : 15, ttl: (typeof src.ttl == 'number') ? src.ttl : 300,
            groups: Array.isArray(src.groups) ? src.groups : null,   // null = all; match against storeEvent.ids prefixes
            queue: [], sending: false, queuesize: (typeof src.queuesize == 'number') ? src.queuesize : api.queueMax
        };
        if (typeof src.url == 'string') {
            try { const u = new URL(src.url); hook.host = u.hostname; hook.port = u.port ? parseInt(u.port) : (u.protocol === 'http:' ? 80 : 443); hook.path = u.pathname + u.search; hook.secure = (u.protocol === 'https:'); hook.url = u; } catch (ex) { hook.enabled = false; logline('rejected', hook.name + ': invalid url'); }
            if (hook.url && !hook.secure && src.allowinsecurelocal !== true) { hook.enabled = false; logline('rejected', hook.name + ': http url requires AllowInsecureLocal'); }
        } else { if (['email','msg','push'].indexOf(hook.type) < 0) hook.enabled = false; }
        api.hooks.push(hook);
    }

    function matchEvent(hook, event) {
        if (hook.events == null) return true;
        const et = (typeof event.etype == 'string') ? event.etype : '';
        const ac = (typeof event.action == 'string') ? event.action : '';
        for (const f of hook.events) { if (f === et || f === ac) return true; }
        return false;
    }
    function matchGroups(hook, event) {
        if (hook.groups == null) return true;
        const ids = Array.isArray(event.ids) ? event.ids : [];
        for (const id of ids) { for (const g of hook.groups) { if (id == g || id.startsWith(g + '/') || id.startsWith(g + '|')) return true; } }
        return false;
    }

    function payload(hook, event) {
        const msg = (typeof event.msg == 'string') ? event.msg : JSON.stringify(event).substring(0, 400);
        const who = (typeof event.userid == 'string') ? event.userid : (typeof event.nodeid == 'string' ? event.nodeid : 'server');
        if (hook.type === 'slack') return { text: '*MeshCentral* `' + (event.etype || '') + (event.action ? '/' + event.action : '') + '` — ' + msg + ' (' + who + ')' };
        if (hook.type === 'teams') return { '@type': 'MessageCard', '@context': 'https://schema.org/extensions', themeColor: '0076D9', title: 'MeshCentral event', text: msg, summary: (event.etype || 'event') + ' by ' + who };
        return event; // generic: the stored event doc, verbatim
    }

    function send(hook, body, attempts, cb) {
        if (transport) return transport(hook, body, cb); // test seam
        let done = false;
        try {
            const data = Buffer.from(JSON.stringify(body));
            const headers = { 'Content-Type': 'application/json', 'Content-Length': data.length, 'User-Agent': 'MeshCentral-Webhooks/1' };
            const sig = api.signBody(hook, data);
            if (sig != null) headers['X-MeshCentral-Signature'] = sig;
            const req = (hook.secure ? https : http).request({ host: hook.host, port: hook.port, path: hook.path, method: 'POST', timeout: 10000, headers: headers }, function (res) {
                if (done) return; done = true;
                res.resume();
                cb(null, res.statusCode);
            });
            req.on('error', function (err) { if (done) return; done = true; cb(err); });
            req.on('timeout', function () { if (done) return; done = true; try { req.destroy(); } catch (ex) { } cb(new Error('timeout')); });
            req.write(data); req.end();
        } catch (ex) { if (!done) { done = true; cb(ex); } }
    }

    function pump(hook) {
        if (hook.sending || hook.disabled || !hook.enabled) return;
        const item = hook.queue.shift();
        if (item == null) return;
        hook.sending = true;
        send(hook, item.body, item.attempt, function (err, status) {
            hook.sending = false;
            if (err == null && status >= 200 && status < 300) { api.sent++; audit(hook, 'sent', 'ok'); pump(hook); return; }
            api.failed++;
            const permanent = (err == null && status >= 400 && status < 500);
            if (permanent) { hook.disabled = true; api.disabled++; audit(hook, 'disabled', 'HTTP ' + status); return; }
            if (item.attempt < 2) { setTimeout(function () { hook.queue.unshift(Object.assign({}, item, { attempt: item.attempt + 1 })); pump(hook); }, item.attempt == 0 ? 1000 : 8000); audit(hook, 'retry', err ? String(err.message || err) : ('HTTP ' + status)); }
            else { audit(hook, 'dropped', 'retries exhausted' + (status ? (' HTTP ' + status) : '')); pump(hook); }
        });
    }

    // THE emit — called from DispatchEvent. Must never throw into the event path.
    api.emit = function (storeEvent) {
        try {
            if ((typeof storeEvent == 'object') && storeEvent.etype === 'webhook') return; // recursion guard
            for (const hook of api.hooks) {
                if (!hook.enabled || hook.disabled) continue;
                if (!matchEvent(hook, storeEvent) || !matchGroups(hook, storeEvent)) continue;
                if (hook.type === 'email' || hook.type === 'msg' || hook.type === 'push') { fanout(hook, storeEvent); continue; }
                if (hook.queue.length >= hook.queuesize) { hook.queue.shift(); logline('backpressure', hook.name + ': dropped oldest queued event'); }
                hook.queue.push({ body: payload(hook, storeEvent), attempt: 0 });
                setImmediate(pump, hook);
            }
        } catch (ex) { logline('error', 'emit: ' + (ex.message || ex)); }
    };

    function ntfyUrlFor(handle) {
        try {
            if (handle.startsWith('ntfy:')) {
                const cfgn = (parent.config && parent.config.messaging && parent.config.messaging.ntfy) ? parent.config.messaging.ntfy : null;
                const server = (cfgn && typeof cfgn.server == 'string') ? cfgn.server : 'ntfy.sh';
                return (server.indexOf('127.0.0.1') == 0 || server.indexOf('localhost') == 0 ? 'http://' : 'https://') + server + '/' + handle.substring(5);
            }
        } catch (ex) { }
        return null;
    }
    function queueHttp(hook, fullurl, opts, attempt) {
        let u; try { u = new URL(fullurl); } catch (ex) { api.failed++; audit(hook, 'failed', 'bad target url'); return; }
        const data = Buffer.from(opts.bodyText);
        const headers = { 'Content-Type': opts.contentType || 'application/json', 'Content-Length': data.length, 'User-Agent': 'MeshCentral-Webhooks/1' };
        let done = false, req;
        const finish = function (err, status) {
            if (done) return; done = true;
            if (err == null && status >= 200 && status < 300) { api.sent++; audit(hook, 'sent', 'ok'); return; }
            api.failed++;
            if (err == null && status >= 400 && status < 500) { audit(hook, 'disabled', 'HTTP ' + status); return; }
            if (attempt < 2) { setTimeout(function () { queueHttp(hook, fullurl, opts, attempt + 1); }, attempt == 0 ? 1000 : 8000); audit(hook, 'retry', err ? String(err.message || err) : ('HTTP ' + status)); }
            else audit(hook, 'dropped', 'retries exhausted');
        };
        if (transport) { transport({ name: hook.name, type: 'http-direct', host: u.hostname, port: u.port ? parseInt(u.port) : (u.protocol === 'https:' ? 443 : 80), path: u.pathname, secure: u.protocol === 'https:' }, data.toString(), function (err, status) { finish(err, status); }); return; }
        try {
            req = (u.protocol === 'https:' ? https : http).request({ host: u.hostname, port: u.port ? parseInt(u.port) : (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, method: opts.method || 'POST', timeout: 10000, headers: headers, agent: false }, function (res) { res.resume(); finish(null, res.statusCode); });
            req.on('error', function (e) { finish(e); });
            req.on('timeout', function () { try { req.destroy(); } catch (ex) { } finish(new Error('timeout')); });
            req.write(data); req.end();
        } catch (ex) { finish(ex); }
    }
    // S3: server-level channel fan-out reusing the modules MeshCentral already runs (default-off everywhere).
    function adminUsers() {
        const out = [];
        try {
            const users = (parent.webserver && parent.webserver.users) ? parent.webserver.users : {};
            for (const uid in users) { const u = users[uid]; if ((u.siteadmin & 0xFFFFFFF) !== 0 || u.siteadmin === 4294967295) out.push(u); }
        } catch (ex) { }
        return out;
    }
    function allUsers() {
        try { const users = (parent.webserver && parent.webserver.users) ? parent.webserver.users : {}; return Object.values(users); } catch (ex) { return []; }
    }
    function msgFor(hook, storeEvent) {
        return '[MeshCentral] ' + (storeEvent.etype || '') + (storeEvent.action ? ('/' + storeEvent.action) : '') + ': ' + ((typeof storeEvent.msg == 'string') ? storeEvent.msg : JSON.stringify(storeEvent).substring(0, 300));
    }
    function fanout(hook, storeEvent) {
        const m = msgFor(hook, storeEvent);
        try {
            if (hook.type === 'email') {
                if (parent.mailserver == null) return; // mail not configured: strict no-op (default-off)
                const tos = (hook.recipients != null) ? hook.recipients : ((hook.to === 'admins') ? adminUsers().filter(u => typeof u.email == 'string').map(u => u.email) : []);
                for (const t of tos) {
                    try { parent.mailserver.sendMail(t, hook.subject || 'MeshCentral event notification', m, null); api.sent++; audit(hook, 'sent', 'email queued'); }
                    catch (ex) { api.failed++; audit(hook, 'failed', 'email: ' + String(ex.message || ex).substring(0, 80)); }
                }
                return;
            }
            if (hook.type === 'msg') {
                if (parent.msgserver == null) return; // messaging not configured: strict no-op
                const list = (hook.recipients != null) ? hook.recipients.map(r => ({ h: r })) : allUsers().filter(u => typeof u.msghandle == 'string' && u.msghandle.length > 0).map(u => ({ h: u.msghandle, u: u }));
                for (const r of list) {
                    const target = ntfyUrlFor(r.h);
                    if (target != null) { queueHttp(hook, target, { method: 'POST', bodyText: m, contentType: 'text/plain' }, 0); continue; }
                    try {
                        parent.msgserver.sendMessage(r.h, m, (r.u && r.u.domain) ? r.u.domain : '', function (ok) {
                            if (ok === true) { api.sent++; audit(hook, 'sent', 'handle ok'); } else { api.failed++; audit(hook, 'failed', 'handle rejected'); }
                        });
                    } catch (ex) { api.failed++; audit(hook, 'failed', 'msg: ' + String(ex.message || ex).substring(0, 80)); }
                }
                return;
            }
            if (hook.type === 'push') {
                if (parent.webpush == null || parent.webserver == null || typeof parent.webserver.performWebPush != 'function') return; // web-push not configured: strict no-op
                const users = (hook.recipients != null) ? hook.recipients.map(r => (parent.webserver.users || {})['user//' + r]).filter(u => u != null) : adminUsers();
                for (const u of users) {
                    if (!Array.isArray(u.webpush) || u.webpush.length == 0) continue;
                    try {
                        parent.webserver.performWebPush(u.domain ? { id: u.domain, title: '' } : { id: '', title: '' }, u, { title: 'MeshCentral', body: m, icon: hook.icon }, { TTL: hook.ttl });
                        api.sent++; audit(hook, 'sent', 'push dispatched');
                    } catch (ex) { api.failed++; audit(hook, 'failed', 'push: ' + String(ex.message || ex).substring(0, 80)); }
                }
                return;
            }
        } catch (ex) { logline('error', 'fanout: ' + (ex.message || ex)); }
    }

    // testHook seam: S3 hooks report as not-HTTP-testable (fired directly through fanout by meshctrl --test)
    api.testHook = function (hook) {
        if (hook.type === 'email' || hook.type === 'msg' || hook.type === 'push') { fanout(hook, { etype: 'webhook', action: 'test', msg: 'MeshCentral ' + hook.type + ' test from hook ' + hook.name }); return; }
        const body = payload(hook, { etype: 'webhook', action: 'test', msg: 'MeshCentral webhook test from ' + (hook.name), time: new Date() });
        hook.queue.push({ body: body, attempt: 0 });
        setImmediate(pump, hook);
    };
    api.signBody = function (hook, data) {
        if (hook.secret == null) return null;
        return 'sha256=' + crypto.createHmac('sha256', hook.secret).update(data).digest('hex');
    };
    api.carrySecrets = function (prev) {
        try {
            if (prev == null || !Array.isArray(prev.hooks)) return;
            for (const h of api.hooks) {
                if (h.secret == null) { const o = prev.hooks.filter(function (x) { return x.name == h.name; })[0]; if (o != null && o.secret != null) h.secret = o.secret; }
            }
        } catch (ex) { }
    };
    api.stats = function () { return { hooks: api.hooks.map(h => ({ name: h.name, type: h.type, host: h.host ? h.host : null, enabled: h.enabled && !h.disabled, queued: h.queue.length, signed: h.secret != null, signed: h.secret != null })), sent: api.sent, failed: api.failed, disabled: api.disabled }; };
    return api;
};
