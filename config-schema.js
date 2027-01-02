/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
For Apache 2.0 license see LICENSE.

config-schema.js — declarative validation of MeshCentral config.json for
--check-config and --doctor. Pure: validateConfig(obj) -> { errors, warnings, notes }.

Severity contract (exit codes in meshcentral.js):
- error   : value provably wrong (bad type, port out of range, conflicting DB
            sections, equal conflicting ports) -> --check-config exits 2
- warning : suspect but survivable (unknown top-level section, bool-looking key
            with non-bool value) -> exit stays 0
- note    : key not covered by this schema (intentionally not exhaustive; see
            coverage list below) -> informational only
*/

const PORT = { min: 1, max: 65535 }

function isPort (v) { return typeof v === 'number' && Number.isInteger(v) && v >= PORT.min && v <= PORT.max }
function isStr (v) { return typeof v === 'string' && v.length > 0 }
function isBool (v) { return typeof v === 'boolean' }
function isInt (min, max) { return (v) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max }

// Settings keys actually consumed by the fork (verified by grep of args/config reads)
const SETTINGS = {
    port: [isPort, 'Settings.port must be a TCP port 1-65535'],
    redirport: [isPort, 'Settings.redirport must be a TCP port 1-65535'],
    mpsport: [isPort, 'Settings.mpsport must be a TCP port'],
    agentproxyport: [isPort, 'Settings.agentproxyport must be a TCP port'],
    mpstermport: [isPort, 'Settings.mpstermport must be a TCP port'],
    webrtcport: [isPort, 'Settings.webrtcport must be a TCP port'],
    alias: [isStr, 'Settings.alias must be a non-empty hostname string'],
    cert: [isStr, 'Settings.cert must be a certificate name string'],
    logformat: [(v) => typeof v === 'string' && ['text', 'json'].indexOf(v.toLowerCase()) >= 0, 'Settings.logformat must be "text" or "json"'],
    logservicename: [isStr, 'Settings.logservicename must be a non-empty string'],
    opentelemetry: [isBool, 'Settings.opentelemetry must be true/false'],
    cookiesecure: [(v) => typeof v === 'boolean' || (typeof v === 'string' && ['auto','true','false'].indexOf(v.toLowerCase()) >= 0), 'Settings.cookiesecure must be true, false, or "auto"'],
    webhooks: [(v) => Array.isArray(v) && v.every(x => { if (x == null || typeof x !== 'object') return false; const u = (x.url !== undefined) ? x.url : x.Url, t = (x.type !== undefined) ? x.type : x.Type; return (typeof u === 'string' || (['email','msg','push'].indexOf(String(t).toLowerCase()) >= 0)) && (t === undefined || ['generic','slack','teams','email','msg','push'].indexOf(String(t).toLowerCase()) >= 0); }), 'Settings.webhooks must be an array of { Name, Type: generic|slack|teams, Url, Events?, Groups?, Enabled, Secret?, AuditSent? }'],
    domain: [isStr, 'Settings.domain must be a string'],
    domainfilter: [isBool, 'Settings.domainfilter must be true/false'],
    mdnsscan: [isBool, 'Settings.mdnsscan must be true/false'],
    watchfolder: [isStr, 'Settings.watchfolder must be a path string'],
    logs: [isBool, 'Settings.logs must be true/false'],
    logerrorsonly: [isBool, 'Settings.logerrorsonly must be true/false'],
    minify: [isBool, 'Settings.minify must be true/false'],
    nopkgs: [isBool, 'Settings.nopkgs must be true/false'],
    nopause: [isBool, 'Settings.nopause must be true/false'],
    webrtcdirect: [isBool, 'Settings.webrtcdirect must be true/false'],
    autocert: [isBool, 'Settings.autocert must be true/false'],
    leatherly: [isBool, 'Settings.leatherly must be true/false'],
    maintmode: [isBool, 'Settings.maintmode must be true/false'],
    agentidletimeout: [isInt(0, 100000), 'Settings.agentidletimeout must be an integer (minutes)'],
    sessionpurgeinterval: [isInt(1, 100000), 'Settings.sessionpurgeinterval must be a positive integer'],
    passwordrequirements: [isBool, 'Settings.passwordrequirements must be true/false'],
    salt: [isStr, 'Settings.salt must be a string'],
    serverid: [isStr, 'Settings.serverid must be a string'],
    trustedproxy: [isBool, 'Settings.trustedproxy must be true/false'],
    skipofflinecheck: [isBool, 'Settings.skipofflinecheck must be true/false'],
    db: [isStr, 'Settings.db must be a string (external database selector)'],
    servername: [isStr, 'Settings.servername must be a string'],
    hashpepper: [isStr, 'Settings.HashPepper must be a base64 string'],
    name: [isStr, 'Settings.name must be a string (server display name)'],
    launchchild: [isBool, 'Settings.LaunchChild must be true/false'],
    managealldevicegroups: [(v) => isBool(v) || Array.isArray(v), 'Settings.managealldevicegroups must be true/false or an array of mesh ids'],
    maxactivedomains: [isInt(1, 10000), 'Settings.maxactivedomains must be a positive integer'],
    vp8: [isBool, 'Settings.vp8 must be true/false'],
    webrtcipinfo: [isBool, 'Settings.webrtcipinfo must be true/false'],
    publicipserver: [isStr, 'Settings.publicipserver must be a URL string'],
    publicipurls: [(v) => Array.isArray(v), 'Settings.publicipurls must be an array'],
    publicdnsurls: [(v) => Array.isArray(v), 'Settings.publicdnsurls must be an array'],
    nousermsg: [isBool, 'Settings.nousermsg must be true/false']
}

// Per-domain keys (domains.<id>.*), a verified subset; everything else -> note
const DOMAIN = {
    port: [isPort, 'domain.port must be a TCP port'],
    redirport: [isPort, 'domain.redirport must be a TCP port'],
    agentproxyport: [isPort, 'domain.agentproxyport must be a TCP port'],
    tls: [isBool, 'domain.tls must be true/false'],
    tlsoff: [isBool, 'domain.tlsoff must be true/false'],
    tlssessionresume: [isBool, 'domain.tlssessionresume must be true/false'],
    tlsredirect: [isBool, 'domain.tlsredirect must be true/false'],
    dns: [isStr, 'domain.dns must be a hostname string'],
    cert: [isStr, 'domain.cert must be a string'],
    alias: [isStr, 'domain.alias must be a string'],
    description: [(v) => typeof v === 'string', 'domain.description must be a string'],
    newaccounts: [isBool, 'domain.newaccounts must be true/false'],
    usersessionidle: [isInt(0, 1000000), 'domain.usersessionidle must be an integer (minutes)'],
    userquitwschecktime: [isInt(1, 100000), 'domain.userquitwschecktime must be a positive integer'],
    maxdeviceview: [isInt(0, 1000000), 'domain.maxdeviceview must be a positive integer'],
    agentidleupdatetime: [isInt(0, 1000000), 'domain.agentidleupdatetime must be an integer'],
    autodelete: [isInt(0, 10000), 'domain.autodelete must be an integer (days, 0 = off)'],
    powersaving: [isBool, 'domain.powersaving must be true/false'],
    auth: [(v) => ['sid', 'sspi', 'ldap', 'crowdstrike'].indexOf(v) >= 0, 'domain.auth must be sid | sspi | ldap | crowdstrike'],
    passwordrequirements: [(v) => isBool(v) || (v && typeof v === 'object'), 'domain.passwordrequirements must be a bool or object'],
    logintoken: [isBool, 'domain.logintoken must be true/false'],
    logincollapse: [isBool, 'domain.logincollapse must be true/false'],
    usernameisemail: [isBool, 'domain.usernameisemail must be true/false'],
    agentconsole: [isBool, 'domain.agentconsole must be true/false'],
    nousermsg: [isBool, 'domain.nousermsg must be true/false'],
    mps: [(v) => typeof v === 'object' && v !== null, 'domain.mps must be an object'],
    limits: [(v) => typeof v === 'object' && v !== null, 'domain.limits must be an object'],
    locks: [(v) => typeof v === 'object' && v !== null, 'domain.locks must be an object'],
    uploads: [(v) => typeof v === 'object' && v !== null, 'domain.uploads must be an object'],
    urllimits: [(v) => typeof v === 'object' && v !== null, 'domain.urllimits must be an object'],
    redirects: [(v) => Array.isArray(v) || (v && typeof v === 'object'), 'domain.redirects must be an array or object'],
    title: [(v) => typeof v === 'string', 'domain.title must be a string'],
    amtmanager: [(v) => typeof v === 'object' && v !== null, 'domain.amtmanager must be an object'],
    ipkvm: [isBool, 'domain.ipkvm must be true/false'],
    agentcustomization: [(v) => typeof v === 'object' && v !== null, 'domain.agentcustomization must be an object'],
    homelink: [(v) => v === false || isStr(v) || (v && typeof v === 'object'), 'domain.homelink must be false, a URL string or an object']
}

const DBSECTIONS = ['MySQL', 'MariaDb', 'Postgres', 'MongoDbDb', 'MongoDb']

function lowerTable (t) { const o = {}; for (const k in t) o[k.toLowerCase()] = t[k]; return o }
const SETTINGS_L = lowerTable(SETTINGS), DOMAIN_L = lowerTable(DOMAIN)
function typeCheck (obj, table, path, rep) {
    const L = (table === SETTINGS) ? SETTINGS_L : DOMAIN_L
    for (const k in obj) {
        if (k[0] === '_' || k[0] === '$') continue
        const spec = L[k.toLowerCase()]
        if (spec == null) { rep.notes.push(path + '.' + k + ': not covered by schema (check spelling)'); continue }
        if (!spec[0](obj[k])) rep.errors.push({ path: path + '.' + k, msg: spec[1], got: typeof obj[k] === 'object' ? 'object' : String(obj[k]).slice(0, 40) })
    }
}

function validateConfig (config) {
    const rep = { errors: [], warnings: [], notes: [] }
    if (config == null || typeof config !== 'object' || Array.isArray(config)) { rep.errors.push({ path: '(root)', msg: 'config.json must be a JSON object' }); return rep }

    // Top-level sections
    const knownTop = ['Settings', 'domains', 'Cert', 'Certs', 'Smtp', 'LetsEncrypt', 'Plugins', 'Vault', 'Logging', 'Log', 'Assistants', 'IpFilters', 'PushAgentPrune', 'MaintenanceMode', 'MPS', 'MPSTerm', 'MySQL', 'MariaDb', 'Postgres', 'MongoDbDb', 'MongoDb', 'PushMessaging', 'Messaging', 'Limit', 'Limits', 'Locks', 'PowerBootSync', 'MyAccount', 'Assist', 'Agents', 'WebRTC', 'Landing', 'Theme', 'Themes', 'CustomAccountSettings', 'PasswordRequirements', 'UserManagedCert'].map(x => x.toLowerCase())
    for (const k in config) {
        if (k[0] === '_' || k[0] === '$') continue // MeshCentral convention: leading underscore disables / comments a key
        if (knownTop.indexOf(k.toLowerCase()) < 0) rep.warnings.push({ path: k, msg: 'unknown top-level config section (typo? unsupported?)' })
    }

    for (const sk of ['Settings', 'settings']) { if (config[sk] != null) {
        if (typeof config[sk] !== 'object') rep.errors.push({ path: sk, msg: sk + ' must be an object' })
        else typeCheck(config[sk], SETTINGS, sk, rep)
    } }
    if (config.Settings != null && config.settings != null) rep.warnings.push({ path: 'Settings+settings', msg: 'both Settings and settings sections present — one may be ignored' })

    for (const dk of ['domains', 'Domains']) {
        const doms = config[dk]
        if (doms == null) continue
        if (typeof doms !== 'object' || Array.isArray(doms)) { rep.errors.push({ path: dk, msg: dk + ' must be an object of { id: {...} }' }); continue }
        for (const d in doms) {
            const dom = doms[d]
            if (typeof dom !== 'object' || dom == null) { rep.errors.push({ path: dk + '.' + d, msg: 'domain entry must be an object' }); continue }
            typeCheck(dom, DOMAIN, dk + '.' + d, rep)
        }
    }

    // Exactly-one external database rule
    const actives = DBSECTIONS.filter(x => config[x] != null && (config[x].enabled !== false))
    if (actives.length > 1) rep.errors.push({ path: actives.join('+'), msg: 'only one external database section may be configured' })
    for (const x of actives) {
        const s = config[x]
        if (typeof s !== 'object') { rep.errors.push({ path: x, msg: x + ' must be an object' }); continue }
        if (s.port != null && !isPort(s.port)) rep.errors.push({ path: x + '.port', msg: x + '.port must be a TCP port' })
        for (const f of ['user', 'pass', 'host', 'database', 'wallet', 'columnsize']) if (s[f] != null && typeof s[f] !== 'string' && typeof s[f] !== 'number') rep.errors.push({ path: x + '.' + f, msg: x + '.' + f + ' must be a string/number' })
    }

    // Port conflicts
    const ports = []
    if (config.Settings) { if (config.Settings.port != null) ports.push(['Settings.port', config.Settings.port]); if (config.Settings.redirport != null) ports.push(['Settings.redirport', config.Settings.redirport]); if (config.Settings.mpsport != null) ports.push(['Settings.mpsport', config.Settings.mpsport]) }
    if (config.domains) for (const d in config.domains) { const dom = config.domains[d] || {}; if (dom.port != null) ports.push(['domains.' + d + '.port', dom.port]); if (dom.redirport != null) ports.push(['domains.' + d + '.redirport', dom.redirport]) }
    for (let i = 0; i < ports.length; i++) for (let j = i + 1; j < ports.length; j++) {
        if (ports[i][1] === ports[j][1] && ports[i][0].split('.').pop() !== ports[j][0].split('.').pop()) rep.warnings.push({ path: ports[i][0] + '=' + ports[j][0], msg: 'same port ' + ports[i][1] + ' used for two different services' })
    }

    if (config.Smtp != null && typeof config.Smtp === 'object' && config.Smtp.port != null && !isInt(1, 65535)(config.Smtp.port)) rep.errors.push({ path: 'Smtp.port', msg: 'Smtp.port must be a TCP port' })
    if (config.LetsEncrypt != null) { const le = config.LetsEncrypt; if (le.Email != null && !/^[^@\s]+@[^@\s]+$/.test(le.Email)) rep.errors.push({ path: 'LetsEncrypt.Email', msg: 'LetsEncrypt.Email must be a valid email address' }); if (le.production != null && !isBool(le.production)) rep.errors.push({ path: 'LetsEncrypt.production', msg: 'must be true/false' }) }

    return rep
}

function maskWebhookSecrets (configJsonText) {
    // P4 admin hygiene: replace every Settings.Webhooks[].Secret with the carry sentinel. Returns masked text (input untouched on any parse issue).
    try {
        const o = JSON.parse(configJsonText);
        const s = o.Settings || o.settings; if (s == null) return configJsonText;
        const wl = s.Webhooks || s.webhooks; if (!Array.isArray(wl)) return configJsonText;
        for (const w of wl) { if (w != null && typeof w == 'object') { if (w.Secret != null) w.Secret = '__SECRETCARRY__'; if (w.secret != null) w.secret = '__SECRETCARRY__'; } }
        return JSON.stringify(o);
    } catch (ex) { return configJsonText; }
};

module.exports = { validateConfig, maskWebhookSecrets }
