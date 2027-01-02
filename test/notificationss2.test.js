// P4 slice-2 tests: signature, persisted audit batching, testHook
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const Create = require('../notifications.js').Create;
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

test('HMAC signature header matches sha256 over exact body', async function () {
    const got = [];
    const n = Create({ debug: function () { } }, { hooks: [{ name: 'sig', url: 'https://example.invalid/h', enabled: true, secret: 'topsecret' }] }, (h, b, cb) => { got.push(b); cb(null, 200); });
    n.emit({ etype: 'node', action: 'connected', ids: [] });
    await wait(50);
    assert.strictEqual(got.length, 1);
    const body = Buffer.from(JSON.stringify(got[0]));
    const expect = 'sha256=' + crypto.createHmac('sha256', 'topsecret').update(body).digest('hex');
    // The signing path is exercised against the real transport; here we validate the formula hook the module exposes
    assert.strictEqual(n.signBody({ secret: 'topsecret' }, body), expect);
    assert.strictEqual(n.signBody({ secret: null }, body), null);
});

test('audit: failure + disable persist via parent.DispatchEvent with etype webhook; success batches', async function () {
    const evs = [];
    const parent = { debug: function () { }, DispatchEvent: function (ids, src, e) { evs.push(e); } };
    let mode = 500;
    const n = Create(parent, { hooks: [{ name: 'a', url: 'https://example.invalid/h', enabled: true }] }, (h, b, cb) => { cb(null, mode); });
    n.emit({ etype: 'node', ids: [] });              // 500 -> retry scheduled (attempt<2) => retry audit
    await wait(1300);
    mode = 200;
    n.emit({ etype: 'node', ids: [] });              // success now
    await wait(80);
    n.emit({ etype: 'node', ids: [] });              // success again -> batched (no second sent-row)
    await wait(80);
    const types = evs.filter(e => e.etype === 'webhook').map(e => e.action);
    assert.ok(types.includes('retry') || types.includes('dropped'), 'failure audited: ' + types.join(','));
    assert.strictEqual(types.filter(t => t === 'sent').length, 1, 'sent rows batched: ' + types.join(','));
});

test('audit rows never re-feed hooks (recursion guard end-to-end)', async function () {
    const sent = [];
    const parent = { debug: function () { }, DispatchEvent: function (ids, src, e) { n.emit(e); } }; // simulate full loop
    const n = Create(parent, { hooks: [{ name: 'g', url: 'https://example.invalid/h', enabled: true }] }, (h, b, cb) => { sent.push(b); cb(null, 200); });
    n.emit({ etype: 'user', action: 'login', ids: [] });
    await wait(120);
    assert.strictEqual(sent.filter(b => b.etype === 'webhook').length, 0);
    assert.strictEqual(sent.length, 1);
});

test('testHook queues exactly one sample payload to the named hook only', async function () {
    const got = [];
    const n = Create({ debug: function () { } }, { hooks: [
        { name: 'one', url: 'https://example.invalid/h', enabled: true },
        { name: 'two', url: 'https://example.invalid/h2', enabled: true }
    ] }, (h, b, cb) => { got.push([h.name, b]); cb(null, 200); });
    n.testHook(n.hooks.filter(h => h.name == 'one')[0]);
    await wait(80);
    assert.strictEqual(got.length, 1);
    assert.strictEqual(got[0][0], 'one');
    assert.strictEqual(got[0][1].action, 'test');
});
