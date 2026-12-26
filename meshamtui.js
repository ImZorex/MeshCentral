/**
 * @file meshamtui.js
 * @author Ylian Saint-Hilaire (adaptation) 
 * @copyright Intel Corporation 2018-2026
 * @license Apache-2.0
 * @description Reverse proxy for the Intel AMT embedded web console (device-local
 *   HTTP on localhost:16992) exposed to the browser through the MeshAgent's TCP
 *   tunnel endpoint. Each entry is: browser -> /amtui.ashx/<nodeid>/<path> ->
 *   MiniRouter loopback -> agent tunnel -> localhost:16992 on the device.
 *   HTTP digest credentials are taken from the device group AMT settings
 *   (mesh.amt.user/mesh.amt.password), so the browser never sees a 401 prompt.
 */

const http = require('http');
const crypto = require('crypto');

module.exports.CreateAmtUiProxy = function (parent) {
    const obj = {};
    const routers = {};                   // nodeid -> { router, port, refs, closeTimer }
    const IDLE_CLOSE_MS = 60000;

    // Get (lazily start) the loopback router for a device nodeid, then invoke cb(port)
    function ensureRouter(nodeid, cb) {
        var r = routers[nodeid];
        if (r != null) {
            if (r.closeTimer != null) { clearTimeout(r.closeTimer); r.closeTimer = null; }
            cb(r.port); return;
        }
        const MiniRouter = require('./meshipkvm').CreateMiniRouter;
        r = { router: MiniRouter(parent, nodeid, 'localhost', 16992), refs: 0, closeTimer: null, port: null };
        routers[nodeid] = r;
        r.router.start(function () {
            r.port = r.router.tcpServerPort;
            cb(r.port);
        });
    }

    function releaseRouter(nodeid) {
        const r = routers[nodeid];
        if (r == null) return;
        r.closeTimer = setTimeout(function () { 
            if (routers[nodeid] === r) { try { r.router.stop(); } catch (ex) { } delete routers[nodeid]; }
        }, IDLE_CLOSE_MS);
    }

    // Minimal HTTP digest client helper
    function digestHeader(method, path, challenge, user, pass) {
        try {
            const realm = /realm="?([^",]+)"?/.exec(challenge);
            const nonce = /nonce="?([^",]+)"?/.exec(challenge);
            const qop = /qop="?([^",]+)"?/.exec(challenge);
            if (realm == null || nonce == null) return null;
            const cnonce = crypto.randomBytes(8).toString('hex');
            const nc = '00000001';
            const ha1 = crypto.createHash('md5').update(user + ':' + realm[1] + ':' + pass).digest('hex');
            const ha2 = crypto.createHash('md5').update(method + ':' + path).digest('hex');
            const response = (qop != null)
                ? crypto.createHash('md5').update(ha1 + ':' + nonce[1] + ':' + nc + ':' + cnonce + ':' + qop[1].split(',')[0] + ':' + ha2).digest('hex')
                : crypto.createHash('md5').update(ha1 + ':' + nonce[1] + ':' + ha2).digest('hex');
            var h = 'Digest username="' + user + '", realm="' + realm[1] + '", nonce="' + nonce[1] + '", uri="' + path + '", response="' + response + '"';
            if (qop != null) { h += ', qop=' + qop[1].split(',')[0] + ', nc=' + nc + ', cnonce="' + cnonce + '"'; }
            return h;
        } catch (ex) { return null; }
    }

    // Handle /amtui.ashx/<nodeidtail>/<path...>  (GET/POST, digest-injected, streamed back)
    obj.handleRequest = function (domain, req, res) {
        // Parse the URL: /amtui.ashx/<tail>/[path]
        var tail = null, subpath = '/';
        const m = /^\/amtui\.ashx\/([^\/\?]+)(\/.*)?$/i.exec(req.url);
        if (m == null) { res.writeHead(400); res.end('Bad request'); return; }
        tail = m[1]; subpath = (m[2] != null) ? m[2] : '/';
        if (tail.length < 32 || tail.length > 134) { res.writeHead(400); res.end('Bad request'); return; }
        const nodeid = 'node/' + domain.id + '/' + tail;

        // Check that the user has remote control rights on this node (also validates the node)
        if ((req.session == null) || (req.session.userid == null)) { res.writeHead(401); res.end('Not logged in'); return; }
        const user = parent.users[req.session.userid];
        if (user == null) { res.writeHead(401); res.end('Not logged in'); return; }
        parent.GetNodeWithRights(domain, user, nodeid, function (node, rights, usageStats) {
            if (node == null) { res.writeHead(404); res.end('Device not found'); return; }
            if ((rights & 0x00000008) == 0) // MESHRIGHT_REMOTECONTROL { res.writeHead(403); res.end('Access denied'); return; }

            // Device must have a live agent (the tunnel endpoint is the agent)
            if (parent.wsagents[tail] == null) { res.writeHead(502); res.end('Device agent is not connected'); return; }

            // AMT web credentials: device record wins, then group policy, then domain adminaccounts
            const mesh = parent.meshes[node.meshid];
            var amtuser = (mesh != null && mesh.amt != null && typeof mesh.amt.user == 'string') ? mesh.amt.user : null;
            var amtpass = (mesh != null && mesh.amt != null && typeof mesh.amt.password == 'string') ? mesh.amt.password : null;
            if ((amtuser == null || amtpass == null) && node.intelamt != null) { if (amtuser == null && typeof node.intelamt.user == 'string') amtuser = node.intelamt.user; if (amtpass == null && typeof node.intelamt.pass == 'string') amtpass = node.intelamt.pass; }
            if ((amtuser == null || amtpass == null) && domain.amtmanager != null && Array.isArray(domain.amtmanager.adminaccounts) && domain.amtmanager.adminaccounts.length > 0) { if (amtuser == null) amtuser = domain.amtmanager.adminaccounts[0].user; if (amtpass == null) amtpass = domain.amtmanager.adminaccounts[0].pass; }
            if (amtuser == null) amtuser = 'admin';

            ensureRouter(nodeid, function (port) { fetchAmt(port, subpath, 0); });

            function sendToBrowser(amtres) {
                const headers = Object.assign({}, amtres.headers);
                delete headers['www-authenticate'];
                delete headers['transfer-encoding'];
                headers['x-frame-options'] = 'SAMEORIGIN';    // override device DENY + server middleware for same-origin embed
                delete headers['content-security-policy'];    // device CSP would block frame embedding
                // Keep page assets on the proxy: rewrite absolute references to device port 16992/16994
                if (typeof headers['location'] == 'string') {
                    if (headers['location'].startsWith('/')) { headers['location'] = '/amtui.ashx/' + tail + headers['location']; }
                    else { headers['location'] = headers['location'].replace(/^https?:\/\/[^\/]+(:16992|:443)?/i, '/amtui.ashx/' + tail); }
                }
                res.writeHead(amtres.statusCode, headers);
                amtres.pipe(res);
            }

            function fetchAmt(p, urlpath, attempt) {
                const options = { host: '127.0.0.1', port: p, path: urlpath, method: req.method, headers: Object.assign({}, req.headers) };
                delete options.headers['host']; delete options.headers['cookie']; delete options.headers['authorization'];
                if (amtpass != null && attempt > 0) { /* auth header added on 401 retry below */ }
                const r = http.request(options, function (amtres) {
                    if (amtres.statusCode == 401 && amtpass != null && attempt == 0) {
                        amtres.resume();
                        const challenge = amtres.headers['www-authenticate'];
                        if (typeof challenge == 'string' && challenge.startsWith('Digest')) {
                            const auth = digestHeader(req.method, urlpath, challenge, amtuser, amtpass);
                            if (auth != null) {
                                options.headers['authorization'] = auth;
                                const r2 = http.request(options, function (amtres2) { sendToBrowser(amtres2); releaseRouter(nodeid); });
                                r2.on('error', function () { res.writeHead(502); res.end('Proxy error'); releaseRouter(nodeid); });
                                if (req.method == 'POST' || req.method == 'PUT') req.pipe(r2); else r2.end();
                                return;
                            }
                        }
                        sendToBrowser(amtres); releaseRouter(nodeid); return;
                    }
                    sendToBrowser(amtres); releaseRouter(nodeid);
                });
                r.on('error', function () { if (!res.headersSent) { res.writeHead(502); res.end('Tunnel error'); } releaseRouter(nodeid); });
                if (req.method == 'POST' || req.method == 'PUT') req.pipe(r); else r.end();
            }
        });
    };

    obj.stop = function () { for (var nodeid in routers) { try { routers[nodeid].router.stop(); } catch (ex) { } } };

    return obj;
};