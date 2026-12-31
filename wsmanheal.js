/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — AMT wsman self-heal policy (fix for post-ME-reboot poison).

Root cause (controlled experiment, other lane, 2026-12-31): when an ME reboots, the server's
wsman machinery bound to that CIRA connection keeps its per-connection state (digest
nonce/counter context and the pending-request channel) from the OLD boot. New wsman GETs
multiplex onto it and pend forever with no callback — the KVMR side of the same CIRA link is
unaffected, so the tunnel looks alive. Restarting the server clears it because the whole
connection map goes with it.

This module is the pure POLICY: count consecutive wsman failures (timeout / 401 / post-retry
408) per CIRA connection; past the threshold, ask the caller to drop-and-redial that one
connection — the exact semantics a server bounce provided, scoped to a single device link.
Counter is PER-CONNECTION (not per-connection-per-class): the poison is a boot-level property
of the link, so every class on that connection fails together; per-class counters would dilute
the signal across the ~30 classes of an AMTstate dump and delay the heal. A single success on
the connection resets it (a live ME answers; transient one-offs do not accumulate).

State is held in a WeakMap keyed by the connection object, so entries die with the socket —
no leak, no sweep timer. Deterministic and unit-testable with plain fake conn objects.
*/

'use strict';

module.exports.Create = function (opts) {
    opts = opts || {};
    const threshold = (typeof opts.threshold == 'number' && opts.threshold > 0) ? opts.threshold : 2;
    const states = new WeakMap();

    const api = {};
    api.threshold = threshold;

    // note(conn, ok) -> { count, crossed } ; crossed=true means the caller should drop-and-redial conn.
    // A cross is reported EXACTLY ONCE per poison episode (count keeps growing only until heal fires).
    api.note = function (conn, ok) {
        if (conn == null) return { count: 0, crossed: false };
        let s = states.get(conn);
        if (s == null) { s = { count: 0, healed: false }; states.set(conn, s); }
        if (ok) { s.count = 0; s.healed = false; return { count: 0, crossed: false }; }
        s.count++;
        if (!s.healed && s.count >= threshold) { s.healed = true; return { count: s.count, crossed: true }; }
        return { count: s.count, crossed: false };
    };

    // Introspection for tests/diagnostics
    api.get = function (conn) { const s = states.get(conn); return s == null ? null : { count: s.count, healed: s.healed }; };
    api.forget = function (conn) { states.delete(conn); };

    return api;
};
