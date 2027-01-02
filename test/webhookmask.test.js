// webhook admin masking helper: node --test test/webhookmask.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { maskWebhookSecrets } = require('../config-schema.js');

test('secrets masked, everything else preserved', function () {
    const cfg = JSON.stringify({ Settings: { Webhooks: [{ Name: 'a', Url: 'https://x', Secret: 'REALSECRET' }, { name: 'b', url: 'https://y', secret: 'REALSECRET2', Events: ['login'] }] } });
    const out = JSON.parse(maskWebhookSecrets(cfg));
    const wl = out.Settings.Webhooks;
    assert.strictEqual(wl[0].Secret, '__SECRETCARRY__');
    assert.strictEqual(wl[1].secret, '__SECRETCARRY__');
    assert.strictEqual(wl[1].Events[0], 'login');
    assert.ok(maskWebhookSecrets(cfg).indexOf('REALSECRET') < 0);
});
test('passthrough on non-json / no webhooks', function () {
    assert.strictEqual(maskWebhookSecrets('not json'), 'not json');
    assert.strictEqual(maskWebhookSecrets('{"Settings":{}}'), '{"Settings":{}}');
});
