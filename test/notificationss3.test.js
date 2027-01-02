// P4 slice-3 tests: server-level channel fan-out (email / msg-handle / web-push)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Create = require('../notifications.js').Create;
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

test('email hook: real sendMail calls to explicit recipients; no Url needed', async function () {
    const mail = [];
    const parent = { debug: function () { }, mailserver: { sendMail: function (to, s, t, h) { mail.push({ to: to, subject: s, text: t }); } } };
    const n = Create(parent, { hooks: [{ name: 'mail', type: 'email', recipients: ['ops@example.com'], enabled: true, events: ['login'] }] });
    n.emit({ etype: 'user', action: 'login', ids: [] });
    n.emit({ etype: 'node', action: 'disconnected', ids: [] });
    await wait(30);
    assert.strictEqual(mail.length, 1);
    assert.strictEqual(mail[0].to, 'ops@example.com');
    assert.ok(mail[0].subject.includes('MeshCentral'));
    assert.strictEqual(n.stats().sent, 1);
});

test('email Recipients admins = siteadmins with email; disabled mailserver = silent no-op', async function () {
    const mail = [];
    const parent = {
        debug: function () { }, mailserver: { sendMail: function (to) { mail.push(to); } },
        webserver: { users: { 'user//admin': { _id: 'user//admin', siteadmin: 4294967295, email: 'a@x' }, 'user//bob': { _id: 'user//bob', siteadmin: 1024 }, 'user//al': { _id: 'user//al', siteadmin: 4294967295 } } }
    };
    const n = Create(parent, { hooks: [{ name: 'm', type: 'email', to: 'admins', enabled: true }] });
    n.emit({ etype: 'user', action: 'accountchange', ids: [] });
    await wait(30);
    assert.deepStrictEqual(mail, ['a@x']);
    const n2 = Create({ debug: function () { } }, { hooks: [{ name: 'm', type: 'email', to: 'admins', enabled: true }] });
    n2.emit({ etype: 'user', ids: [] });  // no mailserver: must not throw
    await wait(20);
    assert.strictEqual(n2.stats().sent, 0);
});

test('msg hook fans out to opted-in user handles via msgserver.sendMessage (real callback contract)', async function () {
    const sentm = [];
    const parent = {
        debug: function () { },
        msgserver: { sendMessage: function (to, msg, domain, cb) { sentm.push(to); cb(true); } },
        webserver: { users: { 'user//a': { _id: 'user//a', msghandle: 'telegram:111' }, 'user//b': { _id: 'user//b' }, 'user//c': { _id: 'user//c', msghandle: 'ntfy:topicC' } } }
    };
    const direct = [];
    const n = Create(parent, { hooks: [{ name: 'msgh', type: 'msg', enabled: true, events: ['authfail'] }] }, function (h, b, cb) { direct.push(h); cb(null, 200); });
    n.emit({ etype: 'user', action: 'authfail', ids: [] });
    await wait(30);
    assert.deepStrictEqual(sentm, ['telegram:111']);
    assert.strictEqual(direct.length, 1); assert.ok(String(direct[0].path).includes('/topicC'));
    assert.strictEqual(n.stats().sent, 2);
});

test('msg hook honors explicit Recipients list', async function () {
    const sentm = [];
    const parent = { debug: function () { }, msgserver: { sendMessage: function (to, msg, d, cb) { sentm.push(to); cb(true); } } };
    const n = Create(parent, { hooks: [{ name: 'x', type: 'msg', recipients: ['discord:someone'], enabled: true }] }, function (h, b, cb) { sentm.push(h.name); cb(null, 200); });
    n.emit({ etype: 'node', ids: [] });
    await wait(30);
    assert.deepStrictEqual(sentm, ['discord:someone']);
});

test('push hook uses performWebPush only for users with subscriptions; module absent = no-op', async function () {
    const pushed = [];
    const parent = {
        debug: function () { }, webpush: {},
        webserver: {
            users: { 'user//admin': { _id: 'user//admin', siteadmin: 4294967295, webpush: [{ endpoint: 'https://x' }] }, 'user//bob': { _id: 'user//bob', siteadmin: 4294967295 } },
            performWebPush: function (domain, user, payload, options) { pushed.push({ u: user._id, body: payload.body, ttl: options.TTL }); }
        }
    };
    const n = Create(parent, { hooks: [{ name: 'psh', type: 'push', to: 'admins', enabled: true, ttl: 60 }] });
    n.emit({ etype: 'node', action: 'disconnected', msg: 'gone', ids: [] });
    await wait(30);
    assert.strictEqual(pushed.length, 1);
    assert.strictEqual(pushed[0].u, 'user//admin');
    assert.strictEqual(pushed[0].ttl, 60);
    const n2 = Create({ debug: function () { }, webserver: { users: {} } }, { hooks: [{ name: 'p', type: 'push', enabled: true }] });
    n2.emit({ etype: 'node', ids: [] });
    await wait(20);
    assert.strictEqual(n2.stats().sent, 0);
});

test('S3 hooks default-off: enabled unset = zero traffic', async function () {
    let fired = 0;
    const parent = { debug: function () { }, msgserver: { sendMessage: function (t, m, d, cb) { fired++; cb(true); } }, webserver: { users: { 'user//a': { msghandle: 'ntfy:t' } } } };
    const n = Create(parent, { hooks: [{ name: 'off', type: 'msg' }] });
    n.emit({ etype: 'user', action: 'login', ids: [] });
    await wait(30);
    assert.strictEqual(fired, 0);
});

test('testHook on an msg hook fires the real fanout once', async function () {
    const sentm = [];
    const parent = { debug: function () { }, msgserver: { sendMessage: function (to, msg, d, cb) { sentm.push(msg); cb(true); } }, webserver: { users: { 'user//a': { msghandle: 'ntfy:z' } } } };
    const n = Create(parent, { hooks: [{ name: 't', type: 'msg', enabled: true }] }, function (h, b, cb) { sentm.push(b); cb(null, 200); });
    n.testHook(n.hooks[0]);
    await wait(40);
    assert.strictEqual(sentm.length, 1);
    assert.ok(sentm[0].includes('test'));
});
