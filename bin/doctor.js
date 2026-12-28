/**
 * @file
 * @author MeshCentral fork contributors
 * @copyright Intel (c) 2019-2026 - fork modernization
 * @description Server self-diagnostic. Run with: node meshcentral.js --doctor
 * Prints PASS/WARN/FAIL checks for node version, config, paths, ports,
 * certificates, database, email and agent presence. Exits 0 unless a FAIL occurred.
 */

const fs = require('fs');
const net = require('net');
const dns = require('dns');
const path = require('path');

var results = [];

function add(status, name, detail) { results.push({ s: status, n: name, d: detail }); }
// TS7 catch-variables are Error-typed; ErrnoException.code needs an explicit cast (checkJs allowlist).
function errcode(e) { return (/** @type {NodeJS.ErrnoException} */ (e)).code; }

// Bind-test a TCP port. When occupied, we probe the main HTTPS port once: if a live MeshCentral answers,
// an occupied port is simply our running instance (PASS); otherwise another service owns it (FAIL).
var mcLive = null, mcLiveWaiters = [];
function probeMeshCentral(webPort, cb) {
    if (mcLive !== null) return cb(mcLive);
    mcLiveWaiters.push(cb);
    if (mcLiveWaiters.length > 1) return; // probe already in flight
    var https = require('https');
    var doneCalled = false;
    var done = function (r) { if (doneCalled) return; doneCalled = true; mcLive = r; var w = mcLiveWaiters; mcLiveWaiters = []; for (var i in w) w[i](r); };
    var req = https.get({ host: '127.0.0.1', port: webPort, timeout: 5000, rejectUnauthorized: false }, function (res) {
        var body = '';
        res.on('data', function (d) { body += d; if (body.indexOf('MeshCentral') >= 0) { req.destroy(); done(true); } });
        res.on('end', function () { done(body.indexOf('MeshCentral') >= 0); });
        res.on('error', function () { done(false); });
    });
    req.on('error', function (ex) { done(false); });
    req.on('timeout', function () { req.destroy(); done(false); });
    req.end();
}

function testPort(isHttps, webPort, port, cb) {
    var srv = net.createServer();
    srv.once('error', function (ex) {
        if (errcode(ex) == 'EADDRINUSE') {
            return probeMeshCentral(webPort, function (live) {
                if (live) cb(true, 'in use by the running MeshCentral instance');
                else cb(false, 'port ' + port + ' in use by another process');
            });
        }
        if (errcode(ex) == 'EACCES') return cb(false, 'no permission to bind privileged port ' + port + ' (run as root, setcap node, or use a port above 1024)');
        cb(false, errcode(ex));
    });
    srv.listen(port, '127.0.0.1', function () { srv.close(function () { cb(true, 'available'); }); });
}

function versionLt(a, b) { // "22.20.0" < "22.21.1"
    var x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) < (y[i] || 0)) return true; if ((x[i] || 0) > (y[i] || 0)) return false; }
    return false;
}

function runDoctor(parent, done) {
    var obj = { args: parent.args, config: parent.config, db: parent.db, path: path, fs: fs };
    try { // config-schema validation folded into --doctor (shared with --check-config)
        let rawCfg = parent.config
        try { rawCfg = JSON.parse(fs.readFileSync((parent.args && parent.args.configfile) ? parent.args.configfile : path.join(parent.datapath, 'config.json'), 'utf8')) } catch (ex) { }
        const cr = require('../config-schema.js').validateConfig(rawCfg)
        for (const e of cr.errors) add('FAIL', 'config-schema', e.path + ': ' + e.msg)
        for (const w of cr.warnings) add('WARN', 'config-schema', (w.path || '') + ': ' + (w.msg || 'check spelling'))
        if (!cr.errors.length) add('PASS', 'config-schema', 'valid (' + cr.warnings.length + ' warning(s), ' + cr.notes.length + ' note(s))')
    } catch (ex) { add('WARN', 'config-schema', String(ex).slice(0, 70)) }
    var settings = (parent.config && parent.config.settings) ? parent.config.settings : {};
    // MeshCentral lowercases all config keys on load; accept both original and lower-cased spellings.
    function sget(name) { if (settings[name] !== undefined) return settings[name]; if (settings[name.toLowerCase()] !== undefined) return settings[name.toLowerCase()]; return undefined; }
    var datapath = (parent.datapath ? path.resolve(parent.datapath) : process.cwd());
    var pending = 0, completed = false;

    function finish() {
        if (pending > 0 || completed) return;
        completed = true;
        var width = 0; for (var i in results) { if (results[i].n.length > width) width = results[i].n.length; }
        console.log('\nMeshCentral --doctor');
        console.log('====================\n');
        var fails = 0;
        for (var i in results) {
            var r = results[i];
            console.log('  [' + r.s + '] ' + r.n.padEnd(width) + '  ' + r.d);
            if (r.s === 'FAIL') fails++;
        }
        console.log('\n  ' + results.length + ' checks, ' + fails + ' failure(s).\n');
        done(fails > 0 ? 1 : 0);
    }

    function later(fn) { pending++; fn(function () { pending--; setImmediate(finish); }); }

    // 1: Node version vs package.json engines
    try {
        var pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
        var min = (pkg.engines && pkg.engines.node) ? String(pkg.engines.node).replace(/[^0-9.]/g, '') : '22.0.0';
        var cur = process.version.substring(1);
        if (versionLt(cur, min)) add('FAIL', 'Node.js version', process.version + ' < required ' + min);
        else add('PASS', 'Node.js version', process.version);
    } catch (ex) { add('WARN', 'Node.js version', 'unable to read package.json: ' + ex.message); }

    // 2: Config file
    if (parent.args.configfile) add('INFO', 'Config file', parent.args.configfile);
    else if (fs.existsSync(path.join(parent.datapath, 'config.json'))) add('PASS', 'Config file', path.join(parent.datapath, 'config.json'));
    else add('INFO', 'Config file', 'none, running with defaults (first run?)');

    // 3: Writable paths
    var writable = [['Data path', datapath]];
    if (typeof sget('filesPath') === 'string') writable.push(['Files path', sget('filesPath')]);
    if (typeof sget('agentBinariesPath') === 'string') writable.push(['Agents path', sget('agentBinariesPath')]);
    for (var w in writable) {
        try { fs.accessSync(writable[w][1], fs.constants.W_OK); add('PASS', 'Writable: ' + writable[w][0], writable[w][1]); }
        catch (ex) { add('FAIL', 'Writable: ' + writable[w][0], writable[w][1] + ' NOT writable (' + ex.code + ')'); }
    }

    // 4: Ports (only bind-test ports this instance would use)
    var ports = [];
    if (sget('tlsoffload') !== true) {
        ports.push(['HTTPS (web)', true, (typeof sget('Port') === 'number') ? sget('Port') : ((typeof parent.args.port === 'number') ? parent.args.port : 443)]);
        if (sget('RedirPort') === 0) { add('INFO', 'HTTP redirection', 'disabled'); }
        else if (typeof sget('RedirPort') === 'number') ports.push(['HTTP (redir)', false, sget('RedirPort')]);
        else if (sget('Port') === undefined && parent.args.port === undefined) ports.push(['HTTP (redir)', false, 80]);
    }
    ports.push(['MPS (agents)', false, (typeof sget('MPSPort') === 'number') ? sget('MPSPort') : 4433]);
    var webProbePort = (typeof sget('Port') === 'number') ? sget('Port') : ((typeof parent.args.port === 'number') ? parent.args.port : 443);
    (function nextPort(i) {
        if (i >= ports.length) return;
        later(function (cb) {
            testPort(ports[i][1], webProbePort, ports[i][2], function (ok, d) {
                add(ok ? 'PASS' : 'FAIL', 'Port: ' + ports[i][0] + ' (' + ports[i][2] + ')', d);
                cb();
            });
        });
        nextPort(i + 1);
    })(0);

    // 5: Certificates on disk (expiration check). MeshCentral stores webserver/agent/MPS certs as .crt files in the data path.
    (function certCheck() {
        later(function (cb) {
            var dirs = [datapath];
            var leDir = path.join(datapath, 'letsencrypt', 'certificates');
            if (fs.existsSync(leDir)) dirs.push(leDir);
            var found = 0;
            try {
                var forge = require('node-forge');
                for (var d in dirs) {
                    if (!fs.existsSync(dirs[d])) continue;
                    var crts = fs.readdirSync(dirs[d]).filter(function (f) { return f.endsWith('.crt'); });
                    for (var c in crts) {
                        try {
                            var cert = forge.pki.certificateFromPem(fs.readFileSync(path.join(dirs[d], crts[c]), 'utf8'));
                            var days = Math.floor((cert.validity.notAfter - Date.now()) / 86400000);
                            var cn = (cert.subject.getField('CN') || { value: '?' }).value;
                            add(days < 0 ? 'FAIL' : (days < 30 ? 'WARN' : 'PASS'), 'Cert: ' + crts[c], 'CN=' + cn + ', ' + days + ' day(s) left');
                            found++;
                        } catch (ex) { add('WARN', 'Cert: ' + crts[c], 'unable to parse: ' + ex.message); found++; }
                    }
                }
                if (found === 0) add('INFO', 'Certificates', 'none found in ' + datapath + ' (first run?)');
            } catch (ex) { add('WARN', 'Certificates', 'node-forge unavailable: ' + ex.message); }
            cb();
        });
    })();

    // 6: Let's Encrypt config sanity
    if (sget('LetsEncrypt') != null && sget('LetsEncrypt') !== false) {
        if (!sget('MailTo')) add('WARN', 'Let\'s Encrypt', 'enabled but no MailTo set for notifications');
        else add('PASS', 'Let\'s Encrypt', 'mode ' + sget('LetsEncrypt') + ', email ' + sget('MailTo'));
    }

    // 6b: Certificate recommendation (shared engine with --setup and startup hint)
    try {
        const ca = require('./cert-advice.js').advise(parent.config)
        if (ca.mode === 'public-selfsigned' || ca.mode === 'le-staging') for (const l of ca.lines) add('WARN', 'Cert advice (' + ca.mode + ')', l)
        else for (const l of ca.lines) add('INFO', 'Cert advice (' + ca.mode + ')', l)
    } catch (ex) { add('WARN', 'Cert advice', String(ex).slice(0, 70)) }

    // 7: Server name / DNS
    if (typeof sget('ServerName') === 'string' && sget('ServerName').indexOf('.') > 0) {
        later(function (cb) {
            dns.lookup(sget('ServerName'), function (err, address) {
                add(err ? 'WARN' : 'PASS', 'DNS: ' + sget('ServerName'), err ? 'does not resolve (' + err.code + ')' : address);
                cb();
            });
        });
    }

    // 8: Database reachable
    later(function (cb) {
        try {
            obj.db.GetAll(function (err, docs) {   // Engine-neutral: Get(name) means _id on relational backends
                if (err) add('FAIL', 'Database', 'query failed: ' + err);
                else {
                    var eng = sget('DBEngine');
                    if (!eng && (sget('mongoDb') || sget('MongoDb') || sget('mongodb'))) eng = 'mongodb';
                    if (!eng && (sget('postgres') || sget('PostgresDb') || sget('postgresDb'))) eng = 'postgres';
                    if (!eng && (sget('mariaDB') || sget('mariadb') || sget('mysql') || sget('MySqlDb'))) eng = 'mariadb/mysql';
                    if (!eng && (sget('sqlite3') || sget('SQLite3'))) eng = 'sqlite';
                    docs = docs || [];
                    add('PASS', 'Database', docs.filter(function (d) { return d._id && d._id.indexOf('user//') === 0; }).length + ' account(s), ' + docs.filter(function (d) { return d._id && d._id.indexOf('node//') === 0; }).length + ' device(s), type=' + (eng ? String(eng).toLowerCase() : 'sqlite (default)'));
                }
                cb();
            });
        } catch (ex) { add('FAIL', 'Database', ex.message); cb(); }
    });

        // 8c: Login rate limiting policy (Settings.MaxInvalidLogin)
    later(function (cb) {
        try {
            var rl = sget('maxinvalidlogin');
            if (rl === false) { add('INFO', 'Login rate limit', 'disabled (Settings.MaxInvalidLogin = false) — brute force is not throttled'); }
            else if ((rl == null) || (typeof rl != 'object')) { add('INFO', 'Login rate limit', 'using server defaults (10 failed attempts per 10 min window; configure Settings.MaxInvalidLogin to change)'); }
            else { add('INFO', 'Login rate limit', rl.count + ' failed attempts per ' + rl.time + ' min window' + (typeof rl.coolofftime == 'number' ? (', lockout ' + rl.coolofftime + ' min') : '') + ' (blocking: ' + (rl.blocking || 'iprange') + ', persisted across restarts)'); }
            cb();
        } catch (ex) { add('WARN', 'Login rate limit', ex.message); cb(); }
    });

    // 8b: Storage security (hash pepper + DB record encryption)
later(function (cb) {
        try {
            add(sget('hashpepper') != null ? 'PASS' : 'WARN', 'Security: hash pepper', sget('hashpepper') != null ? 'password hashes are peppered (Settings.HashPepper set)' : 'Settings.HashPepper missing — passwords hash weaker against stolen-DB offline attacks; run --setup or set a base64 secret');
            add(sget('dbrecordsencryptkey') != null ? 'PASS' : 'WARN', 'Security: DB record encryption', sget('dbrecordsencryptkey') != null ? 'sensitive fields encrypted at rest' : 'Settings.DBRecordsEncryptKey missing — password hashes, 2FA secrets and stored SSH/RDP/AMT logins are NOT encrypted at rest');
        } catch (ex) { add('FAIL', 'Security: storage', ex.message); }
        try {
            obj.db.GetAll(function (err, docs) {
                if (err == null && docs != null) {
                    const legacy = docs.filter(function (x) { return x != null && x.type == 'user' && x.passtype == null && (!(typeof x.hash == 'string') || x.hash.indexOf('$scrypt$') !== 0); }).length;
                    if (legacy > 0) add('WARN', 'Security: hash format', legacy + ' account(s) use a legacy password hash format — reset them with: meshcentral --resetaccount [user] --pass [newpass]');
                }
                cb();
            });
        } catch (ex) { cb(); }
    });

    // 9: Registered devices (informational)
    later(function (cb) {
        try {
            // Device count is reported by the Database check (engine-neutral GetAll)
            cb();
        } catch (ex) { cb(); }
    });

    // 10: Email (SMTP) if configured
    if (sget('emailServer')) {
        later(function (cb) {
            var s = net.connect({ host: sget('emailServer'), port: sget('emailPort') || 587, timeout: 5000 });
            s.on('connect', function () { s.destroy(); add('PASS', 'SMTP: ' + sget('emailServer') + ':' + (sget('emailPort') || 587), 'reachable'); cb(); });
            s.on('timeout', function () { s.destroy(); add('FAIL', 'SMTP', 'connection timed out'); cb(); });
            s.on('error', function (ex) { add('FAIL', 'SMTP', errcode(ex)); cb(); });
        });
    } else add('INFO', 'SMTP', 'not configured (no email alerts)');
}

module.exports = { runDoctor: runDoctor };