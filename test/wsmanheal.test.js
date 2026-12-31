// wsmanheal policy unit tests: node --test test/wsmanheal.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Heal = require('../wsmanheal.js');

test('threshold=2 default: cross exactly on second consecutive failure', function () {
    const h = Heal.Create();
    const conn = {};
    assert.deepStrictEqual(h.note(conn, false), { count: 1, crossed: false });
    assert.deepStrictEqual(h.note(conn, false), { count: 2, crossed: true });
});

test('cross reported once per poison episode (no repeat close)', function () {
    const h = Heal.Create();
    const conn = {};
    h.note(conn, false); h.note(conn, false);          // crossed
    assert.deepStrictEqual(h.note(conn, false), { count: 3, crossed: false });
    assert.deepStrictEqual(h.note(conn, false), { count: 4, crossed: false });
});

test('success resets count AND re-arms the next episode', function () {
    const h = Heal.Create();
    const conn = {};
    h.note(conn, false); h.note(conn, false);          // episode 1 crossed
    assert.deepStrictEqual(h.note(conn, true), { count: 0, crossed: false });
    assert.deepStrictEqual(h.note(conn, false), { count: 1, crossed: false });
    assert.deepStrictEqual(h.note(conn, false), { count: 2, crossed: true }, 'episode 2 must also fire');
});

test('non-consecutive failures never cross', function () {
    const h = Heal.Create();
    const conn = {};
    h.note(conn, false);
    h.note(conn, true);
    h.note(conn, false);
    assert.deepStrictEqual(h.note(conn, true), { count: 0, crossed: false });
});

test('per-connection counters are independent (design answer: per-conn, shared across classes)', function () {
    const h = Heal.Create();
    const a = {}, b = {};
    h.note(a, false); h.note(a, false);                // a crossed
    assert.deepStrictEqual(h.note(b, false), { count: 1, crossed: false }, 'b unaffected by a');
});

test('custom threshold respected', function () {
    const h = Heal.Create({ threshold: 3 });
    const conn = {};
    assert.strictEqual(h.threshold, 3);
    h.note(conn, false); h.note(conn, false);
    assert.deepStrictEqual(h.note(conn, false), { count: 3, crossed: true });
});

test('null connection is a safe no-op', function () {
    const h = Heal.Create();
    assert.deepStrictEqual(h.note(null, false), { count: 0, crossed: false });
});

test('introspection: get + forget', function () {
    const h = Heal.Create();
    const conn = {};
    assert.strictEqual(h.get(conn), null);
    h.note(conn, false);
    assert.deepStrictEqual(h.get(conn), { count: 1, healed: false });
    h.forget(conn);
    assert.strictEqual(h.get(conn), null);
});
