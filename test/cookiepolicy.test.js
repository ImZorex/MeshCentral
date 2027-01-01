// Cookie secure-by-default policy tests: node --test test/cookiepolicy.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Policy = require('../cookiepolicy.js');

test('auto: Secure follows browser-side transport', function () {
    const p = Policy.Create({});
    assert.strictEqual(p.secureFor(true), true);
    assert.strictEqual(p.secureFor(false), false);
});

test('true/false overrides are absolute (lab escape hatch)', function () {
    assert.strictEqual(Policy.Create({ cookiesecure: false }).secureFor(true), false);
    assert.strictEqual(Policy.Create({ cookiesecure: true }).secureFor(false), true);
    assert.strictEqual(Policy.Create({ cookiesecure: 'false' }).secureFor(true), false);
    assert.strictEqual(Policy.Create({ cookiesecure: 'true' }).secureFor(false), true);
});

test('req resolver: direct https, offloaded https via x-forwarded-proto, plain http', function () {
    const p = Policy.Create({});
    assert.strictEqual(p.secureForReq({ protocol: 'https', headers: {} }, false), true);
    assert.strictEqual(p.secureForReq({ secure: true, headers: {} }, false), true);
    assert.strictEqual(p.secureForReq({ protocol: 'http', headers: { 'x-forwarded-proto': 'https' } }, true), true);
    assert.strictEqual(p.secureForReq({ protocol: 'http', headers: { 'x-forwarded-proto': 'https' } }, false), false); // forged header without offload config: ignored
    assert.strictEqual(p.secureForReq({ protocol: 'http', headers: {} }, false), false);
});

test('offloaded deployment no longer leaks an un-secure session cookie (today bug: tlsoffload => secure:false static)', function () {
    const p = Policy.Create({});
    // Behind offloader with browser on https: OLD behavior was secure=false regardless; policy now says true
    assert.strictEqual(p.secureForReq({ protocol: 'http', headers: { 'x-forwarded-proto': 'https' } }, true), true);
});

test('sameSite: config wins, lax default when unset', function () {
    assert.strictEqual(Policy.Create({}).sameSite, 'lax');
    assert.strictEqual(Policy.Create({ sessionsamesite: 'strict' }).sameSite, 'strict');
});

test('config schema: cookiesecure values validate', function () {
    const fn = require('../config-schema.js').validateConfig;
    assert.ok(fn({ Settings: { CookieSecure: 'auto' } }).errors.length === 0);
    assert.ok(fn({ Settings: { CookieSecure: true } }).errors.length === 0);
    assert.ok(fn({ Settings: { CookieSecure: 'always' } }).errors.length === 1);
});
