/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
For Apache 2.0 license see LICENSE.

bin/cert-advice.js — one certificate guidance engine, three consumers:
--setup (wizard tail), --doctor (advice rows), server startup (one-liner).

advise(config) -> { mode, lines[] }
mode: 'local' | 'public-selfsigned' | 'le-staging' | 'le-prod' | 'custom'
lines: plain sentences, deployment-aware; empty when nothing to recommend.
*/

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

function sget (settings, name) {
    if (settings == null) return undefined
    if (settings[name] !== undefined) return settings[name]
    for (const k in settings) if (k.toLowerCase() === name.toLowerCase()) return settings[k]
    return undefined
}

function advise (config) {
    const lines = []
    const settings = (config && (config.Settings || config.settings)) || {}
    const domains = (config && (config.domains || config.Domains)) || { '': {} }
    const serverName = sget(settings, 'servername') || sget(settings, 'alias') || 'localhost'
    const le = sget(settings, 'LetsEncrypt') != null ? sget(settings, 'LetsEncrypt') : (config && (config.LetsEncrypt || config.letsencrypt))
    const customCert = sget(settings, 'cert') != null && String(sget(settings, 'cert')).toLowerCase() !== 'none'
    const anyDomainCert = Object.keys(domains).some(d => domains[d] != null && domains[d].cert != null && String(domains[d].cert).toLowerCase() !== 'none')

    let mode = 'local'
    const isLocal = (serverName === 'localhost') || serverName === '' || IPV4.test(serverName) || serverName.indexOf('.') < 0

    if (le != null && le !== false && typeof le === 'object') {
        const staging = (le.staging === true) || (le.production === false)
        mode = staging ? 'le-staging' : 'le-prod'
        if (staging) lines.push('Let\u2019s Encrypt is in STAGING mode: certificates will NOT be trusted by browsers. Once issuance works, switch production on (LetsEncrypt.Production true / wizard option 3) and restart.')
        if (le.email == null && le.Email == null) lines.push('Set LetsEncrypt.Email so you get expiry notifications even though MeshCentral auto-renews.')
        lines.push('MeshCentral answers ACME challenges on the HTTPS port (TLS-ALPN-01): make port ' + (sget(settings, 'port') || 443) + ' reachable from the Internet, otherwise issuance fails silently until renewal does.')
        if (isLocal) lines.push('LetsEncrypt needs a public DNS name: ServerName is "' + serverName + '" — point it at your real FQDN or certificate requests will fail.')
    } else if (customCert || anyDomainCert) {
        mode = 'custom'
        lines.push('Using a custom certificate: keep ServerName ("' + serverName + '") matching the certificate CN/SANs, and check expiry periodically — node meshcentral.js --doctor reports it.')
    } else if (isLocal) {
        mode = 'local'
        lines.push('Self-signed certificate on a local name: fine for evaluation and LAN pilots (accept the browser warning once per client).')
        lines.push('For production: set Settings.ServerName to a public DNS name and enable Let\u2019s Encrypt (run node meshcentral.js --setup, or add a LetsEncrypt section) — agents and Intel AMT sessions behave better with a trusted name.')
    } else {
        mode = 'public-selfsigned'
        lines.push('Public server name ("' + serverName + '") but a SELF-SIGNED certificate: every visitor gets a browser warning and Intel AMT/agent TLS is harder to trust. Recommended: switch to Let\u2019s Encrypt — run node meshcentral.js --setup (staging first, then production).')
    }
    if (isLocal && mode === 'local' && lines.length === 2) lines.push('LAN-only? At minimum pin expectations: users must accept the same warning on every device that connects to https://' + serverName + '.')
    return { mode: mode, lines: lines }
}

module.exports = { advise: advise }
