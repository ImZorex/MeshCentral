/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — P2 cookie secure-by-default policy.

One decision function for the Secure attribute of every Set-Cookie path
(session cookie 'xid', 'twofactor' remember-device cookies). Extracted pure so
the matrix is unit-testable without a live server.

Settings.CookieSecure:
  'auto' (default)  Secure on any request whose transport to the BROWSER is TLS: direct HTTPS, or behind
                    Settings.TLSSpecialize/Offloader when the proxy reports https (x-forwarded-proto).
                    Plain-HTTP direct requests get NO Secure flag — instead of today's behavior where
                    'xid' is Secure-STATIC regardless of transport (breaking nothing today because login
                    needs HTTPS, but silently wrong under offload+http backends) and 'twofactor' is
                    Secure-HARD-CODED (silently dropped by browsers whenever browser-side transport is
                    http, e.g. offloaded deployments).
  true              always Secure (strict; matches old xid default).
  false             never Secure — the documented escape hatch for http-only lab setups (today this
                    is reachable only by the two-knob tlsoffload+sessionsecure dance).
SameSite for twofactor unified to (Settings.SessionSameSite || 'lax') — was undefined when unset
(browser default lax, but inconsistent with xid's explicit 'lax').
*/

'use strict';

module.exports.Create = function (settings) {
    settings = settings || {};
    const raw = settings.cookiesecure;
    const mode = (raw === true) ? true : (raw === false) ? false : (typeof raw == 'string') ? ((raw.toLowerCase() === 'true') ? true : (raw.toLowerCase() === 'false') ? false : raw.toLowerCase()) : 'auto';
    const api = { mode: mode };

    // requestIsTls: caller computes (req.secure || req.protocol=='https' || (offload && x-forwarded-proto=='https'))
    api.secureFor = function (requestIsTls) {
        if (mode === true || mode === 'true') return true;
        if (mode === false || mode === 'false') return false;
        return !!requestIsTls;
    };

    // Express-style req resolver incl. offloader trust (caller must have set 'trust proxy' per tlsoffload, which webserver already does).
    api.secureForReq = function (req, offload) {
        if (req == null) return api.mode !== false;
        if (req.protocol === 'https' || req.secure === true) return api.secureFor(true);
        if (offload && typeof req.headers['x-forwarded-proto'] === 'string' && req.headers['x-forwarded-proto'].split(',')[0].trim() === 'https') return api.secureFor(true);
        return api.secureFor(false);
    };

    api.sameSite = (typeof settings.sessionsamesite == 'string' && settings.sessionsamesite.length > 0) ? settings.sessionsamesite : 'lax';
    return api;
};
