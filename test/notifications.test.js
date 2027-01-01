// P4 notification hooks S1 tests: node --test test/notifications.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Create = require('../notifications.js').Create;

function mkHooks(defs) { return { hooks: defs }; }
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
const parent = { debug: function () { } };

test('default-off: disabled hook receives nothing', async function () {
    const sent = [];
    const n = Create(parent, mkHooks([{ name: 'a', url: 'https://example.invalid/h', enabled: false }]), (h, b, cb) => { sent.push(b); cb(null, 200); });
    n.emit({ etype: 'node', action: 'poweroff', msg: 'x', ids: ['node//abc'] });
    await wait(50);
    assert.strictEqual(sent.length, 0);
});

test('enabled generic hook gets the event verbatim; filters scope it', async function () {
    const got = [];
    const n = Create(parent, mkHooks([{ name: 'g', url: 'https://example.invalid/h', enabled: true, events: ['node'] }]), (h, b, cb) => { got.push(b); cb(null, 204); });
    n.emit({ etype: 'node', action: 'disconnected', msg: 'm1', ids: ['node//abc'] });
    n.emit({ etype: 'user', action: 'accountchange', msg: 'm2', ids: ['user//admin'] });
    await wait(60);
    assert.strictEqual(got.length, 1);
    assert.strictEqual(got[0].etype, 'node');
    assert.strictEqual(n.stats().sent, 1);
});

test('groups filter matches dispatch ids', async function () {
    const got = [];
    const n = Create(parent, mkHooks([{ name: 'grp', url: 'https://example.invalid/h', enabled: true, groups: ['node//abc'] }]), (h, b, cb) => { got.push(b); cb(null, 200); });
    n.emit({ etype: 'node', ids: ['node//zzz'] });
    n.emit({ etype: 'node', ids: ['node//abc', 'user//admin'] });
    await wait(60);
    assert.strictEqual(got.length, 1);
});

test('formatters: slack and teams shapes', async function () {
    const got = [];
    const n = Create(parent, mkHooks([
        { name: 's', url: 'https://example.invalid/h', type: 'slack', enabled: true },
        { name: 't', url: 'https://example.invalid/h', type: 'teams', enabled: true }
    ]), (h, b, cb) => { got.push([h.type, b]); cb(null, 200); });
    n.emit({ etype: 'node', action: 'connected', msg: 'up', userid: 'user//admin', ids: ['node//abc'] });
    await wait(60);
    const s = got.find(g => g[0] === 'slack'), t = got.find(g => g[0] === 'teams');
    assert.ok(s && typeof s[1].text === 'string' && s[1].text.includes('node/connected'));
    assert.ok(t && t[1]['@type'] === 'MessageCard' && t[1].text === 'up');
});

test('4xx permanently disables the hook; 5xx retries then drops', async function () {
    const calls = [];
    const n = Create(parent, mkHooks([{ name: 'x', url: 'https://example.invalid/h', enabled: true }]), (h, b, cb) => { calls.push(1); cb(null, 403); });
    n.emit({ etype: 'node', ids: [] });
    await wait(60);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(n.stats().hooks[0].enabled, false);
    n.emit({ etype: 'node', ids: [] });
    await wait(60);
    assert.strictEqual(calls.length, 1);   // disabled: no further traffic

    const calls5 = [];
    const n5 = Create(parent, mkHooks([{ name: 'y', url: 'https://example.invalid/h', enabled: true }]), (h, b, cb) => { calls5.push(1); cb(new Error('boom')); });
    n5.emit({ etype: 'node', ids: [] });
    await wait(1300);
    assert.strictEqual(calls5.length, 2);  // attempt 0 + 1 retry at 1s
    assert.strictEqual(n5.stats().disabled, 0);
});

test('recursion guard: etype webhook never feeds the hooks', async function () {
    const got = [];
    const n = Create(parent, mkHooks([{ name: 'r', url: 'https://example.invalid/h', enabled: true }]), (h, b, cb) => { got.push(b); cb(null, 200); });
    n.emit({ etype: 'webhook', action: 'sent', ids: [] });
    await wait(50);
    assert.strictEqual(got.length, 0);
});

test('http url rejected without AllowInsecureLocal', function () {
    const n = Create(parent, mkHooks([
        { name: 'insec', url: 'http://lab.local/h', enabled: true },
        { name: 'ok', url: 'http://lab.local/h', enabled: true, allowinsecurelocal: true }
    ]));
    assert.strictEqual(n.stats().hooks[0].enabled, false);
    assert.strictEqual(n.stats().hooks[1].enabled, true);
});

test('backpressure: queue bounded, oldest dropped', async function () {
    const got = [];
    let release = false;
    const n = Create(parent, mkHooks([{ name: 'bp', url: 'https://example.invalid/h', enabled: true, queuesize: 3 }]), (h, b, cb) => { if (release) { got.push(b); cb(null, 200); } else { setTimeout(() => { got.push(b); cb(null, 200); }, 30); } });
    for (let i = 0; i < 12; i++) n.emit({ etype: 'node', n: i, ids: [] });
    await wait(800);
    assert.ok(got.length <= 4 && got.length >= 1, 'bounded delivery under backpressure, got ' + got.length);
});

test('config schema validates Settings.webhooks shapes', function () {
    const fn = require('../config-schema.js').validateConfig;
    assert.strictEqual(fn({ Settings: { Webhooks: [{ Url: 'https://x/y', Type: 'slack' }] } }).errors.length, 0);
    assert.strictEqual(fn({ Settings: { Webhooks: [{ Type: 'slack' }] } }).errors.length, 1);          // missing Url
    assert.strictEqual(fn({ Settings: { Webhooks: [{ Url: 'https://x', Type: 'carrier-pigeon' }] } }).errors.length, 1);
});
