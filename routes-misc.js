/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — route-group extraction (CHECKLIST P2).
Misc static HTTP routes extracted from webserver.js, behavior-preserving.
Handlers here receive closure state via helpers.setupDomain(): everything else
resolves through obj/parent/args exactly as before extraction.
*/

'use strict';

module.exports.Create = function (webserver, args, parent) {
    var obj = { webserver: webserver, args: args, parent: parent };

    obj.setupDomain = function (app, domain, url, h) {
        h = h || {};

        function handleXTermRequest(req, res) {
            const dom = h.checkUserIpAddress(req, res);
            if (dom == null) { return; }
            if ((dom.loginkey != null) && (dom.loginkey.indexOf(req.query.key) == -1)) { res.sendStatus(404); return; } // Check 3FA URL key

            parent.debug('web', 'handleXTermRequest: sending xterm');
            res.set({ 'Cache-Control': 'no-store' });
            if (req.session && req.session.userid) {
                if (req.session.userid.split('/')[1] != dom.id) { res.redirect(dom.url + h.getQueryPortion(req)); return; } // Check if the session is for the correct domain
                var user = obj.webserver.users[req.session.userid];
                if ((user == null) || (req.query.nodeid == null)) { res.redirect(dom.url + h.getQueryPortion(req)); return; } // Check if the user exists

                // Check permissions
                obj.webserver.GetNodeWithRights(dom, user, req.query.nodeid, function (node, rights, visible) {
                    if ((node == null) || ((rights & 8) == 0) || ((rights != 0xFFFFFFFF) && ((rights & 512) != 0))) { res.redirect(dom.url + h.getQueryPortion(req)); return; }

                    var logoutcontrols = { name: user.name };
                    var extras = (req.query.key != null) ? ('&key=' + encodeURIComponent(req.query.key)) : '';
                    if ((dom.ldap == null) && (dom.sspi == null) && (obj.args.user == null) && (obj.args.nousers != true)) { logoutcontrols.logoutUrl = (dom.url + 'logout?' + Math.random() + extras); } // If a default user is in use or no user mode, don't display the logout button

                    // Create a authentication cookie
                    const authCookie = parent.encodeCookie({ userid: user._id, domainid: dom.id, ip: req.clientIp, x: req.session.x }, parent.loginCookieEncryptionKey);
                    const authRelayCookie = parent.encodeCookie({ ruserid: user._id, domainid: dom.id }, parent.loginCookieEncryptionKey);
                    var httpsPort = ((obj.args.aliasport == null) ? obj.args.port : obj.args.aliasport); // Use HTTPS alias port is specified
                    h.render(req, res, h.getRenderPage('xterm', req, dom), h.getRenderArgs({ serverDnsName: obj.webserver.getWebServerName(dom, req), serverRedirPort: obj.args.redirport, serverPublicPort: httpsPort, authCookie: authCookie, authRelayCookie: authRelayCookie, logoutControls: encodeURIComponent(JSON.stringify(logoutcontrols)).replace(/'/g, '%27'), name: h.EscapeHtml(node.name) }, req, dom));
                });
            } else {
                res.redirect(dom.url + h.getQueryPortion(req));
                return;
            }
        }

        function termsPage(req, res, dom, termsArg) {
            res.set({ 'Cache-Control': 'no-store' });
            if (req.session && req.session.userid) {
                if (req.session.userid.split('/')[1] != dom.id) { req.session = null; res.redirect(dom.url + h.getQueryPortion(req)); return; } // Check if the session is for the correct domain
                var user = obj.webserver.users[req.session.userid];
                var logoutcontrols = { name: user.name };
                var extras = (req.query.key != null) ? ('&key=' + encodeURIComponent(req.query.key)) : '';
                if ((dom.ldap == null) && (dom.sspi == null) && (obj.args.user == null) && (obj.args.nousers != true)) { logoutcontrols.logoutUrl = (dom.url + 'logout?' + Math.random() + extras); } // If a default user is in use or no user mode, don't display the logout button
                var x = {}; if (termsArg != null) x.terms = termsArg; x.logoutControls = encodeURIComponent(JSON.stringify(logoutcontrols)).replace(/'/g, '%27');
                h.render(req, res, h.getRenderPage('terms', req, dom), h.getRenderArgs(x, req, dom));
            } else {
                var x2 = {}; if (termsArg != null) x2.terms = termsArg; x2.logoutControls = encodeURIComponent('{}');
                h.render(req, res, h.getRenderPage('terms', req, dom), h.getRenderArgs(x2, req, dom));
            }
        }

        function handleTermsRequest(req, res) {
            const dom = h.checkUserIpAddress(req, res);
            if (dom == null) { return; }
            if ((dom.loginkey != null) && (dom.loginkey.indexOf(req.query.key) == -1)) { res.sendStatus(404); return; } // Check 3FA URL key

            // See if term.txt was loaded from the database
            if ((parent.configurationFiles != null) && (parent.configurationFiles['terms.txt'] != null)) {
                // Send the terms from the database
                termsPage(req, res, dom, encodeURIComponent(parent.configurationFiles['terms.txt'].toString()).split('\'').join('\\\''));
            } else {
                // See if there is a terms.txt file in meshcentral-data
                var p = obj.webserver.path.join(parent.datapath, 'terms.txt');
                if (obj.webserver.fs.existsSync(p)) {
                    obj.webserver.fs.readFile(p, 'utf8', function (err, data) {
                        if (err != null) { parent.debug('web', 'handleTermsRequest: no terms.txt'); res.sendStatus(404); return; }
                        // Send the terms from terms.txt
                        termsPage(req, res, dom, encodeURIComponent(data).split('\'').join('\\\''));
                    });
                } else {
                    // Send the default terms
                    parent.debug('web', 'handleTermsRequest: sending default terms');
                    termsPage(req, res, dom, null);
                }
            }
        }

        function handleRootCertRequest(req, res) {
            const dom = h.getDomain(req);
            if (dom == null) { parent.debug('web', 'handleRootCertRequest: no domain'); res.sendStatus(404); return; }
            if ((dom.loginkey != null) && (dom.loginkey.indexOf(req.query.key) == -1)) { res.sendStatus(404); return; } // Check 3FA URL key
            if ((obj.webserver.userAllowedIp != null) && (h.checkIpAddressEx(req, res, obj.webserver.userAllowedIp, false) === false)) { parent.debug('web', 'handleRootCertRequest: invalid ip'); return; } // Check server-wide IP filter only.
            parent.debug('web', 'handleRootCertRequest()');
            h.setContentDispositionHeader(res, 'application/octet-stream', h.getRootCertName() + '.cer', null, 'rootcert.cer');
            res.send(Buffer.from(h.getRootCertBase64(), 'base64'));
        }

        function handleManifestRequest(req, res) {
            const dom = h.checkUserIpAddress(req, res);
            if (dom == null) { parent.debug('web', 'handleManifestRequest: no domain'); res.sendStatus(404); return; }
            if ((dom.pwa != null) && (dom.pwa.disabled == true)) { parent.debug('web', 'handleManifestRequest: PWA disabled'); res.sendStatus(404); return; }
            const pwa = (dom.pwa != null) ? dom.pwa : {};
            parent.debug('web', 'handleManifestRequest()');
            var manifest = {
                "name": (pwa.name != null) ? pwa.name : ((dom.title != null) ? dom.title : 'MeshCentral Next'),
                "short_name": (pwa.short_name != null) ? pwa.short_name : ((dom.title != null) ? dom.title : 'MeshCentral Next'),
                "description": "Open source web based, remote computer management.",
                "scope": ".",
                "start_url": "/",
                "display": (pwa.display != null) ? pwa.display : "fullscreen",
                "orientation": (pwa.orientation != null) ? pwa.orientation : "any",
                "theme_color": (pwa.themecolor != null) ? pwa.themecolor : "#ffffff",
                "background_color": (pwa.backgroundcolor != null) ? pwa.backgroundcolor : "#ffffff",
                "icons": (pwa.icons != null) ? pwa.icons : [{
                    "src": "pwalogo.png",
                    "sizes": "512x512",
                    "type": "image/png"
                }],
                "shortcuts": pwa.shortcuts
            };
            res.json(manifest);
        }

        function handleWelcomeImageRequest(req, res) {
            const dom = h.checkUserIpAddress(req, res);
            if (dom == null) { return; }

            //res.set({ 'Cache-Control': 'max-age=86400' }); // 1 day
            if (dom.welcomepicture) {
                if ((parent.configurationFiles != null) && (parent.configurationFiles[dom.welcomepicture] != null)) {
                    // Use the welcome image in the database
                    res.set({ 'Content-Type': dom.welcomepicture.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' });
                    res.send(parent.configurationFiles[dom.welcomepicture]);
                    return;
                }

                // Use the configured logo picture
                try { res.sendFile(obj.webserver.common.joinPath(parent.datapath, dom.welcomepicture)); return; } catch (ex) { }
            }

            var imagefile = 'images/mainwelcome.jpg';
            if (dom.sitestyle >= 2) { imagefile = 'images/login/back.png'; }
            if (dom.webpublicpath != null) {
                obj.webserver.fs.exists(obj.webserver.path.join(dom.webpublicpath, imagefile), function (exists) {
                    if (exists) {
                        // Use the domain logo picture
                        try { res.sendFile(obj.webserver.path.join(dom.webpublicpath, imagefile)); } catch (ex) { res.sendStatus(404); }
                    } else {
                        // Use the default logo picture
                        try { res.sendFile(obj.webserver.path.join(parent.webPublicPath, imagefile)); } catch (ex) { res.sendStatus(404); }
                    }
                });
            } else if (parent.webPublicOverridePath) {
                obj.webserver.fs.exists(obj.webserver.path.join(parent.webPublicOverridePath, imagefile), function (exists) {
                    if (exists) {
                        // Use the override logo picture
                        try { res.sendFile(obj.webserver.path.join(parent.webPublicOverridePath, imagefile)); } catch (ex) { res.sendStatus(404); }
                    } else {
                        // Use the default logo picture
                        try { res.sendFile(obj.webserver.path.join(parent.webPublicPath, imagefile)); } catch (ex) { res.sendStatus(404); }
                    }
                });
            } else {
                // Use the default logo picture
                try { res.sendFile(obj.webserver.path.join(parent.webPublicPath, imagefile)); } catch (ex) { res.sendStatus(404); }
            }
        }

        app.get(url + 'terms', handleTermsRequest);
        app.get(url + 'xterm', handleXTermRequest);
        app.get(url + 'MeshServerRootCert.cer', handleRootCertRequest);
        app.get(url + 'manifest.json', handleManifestRequest);
        app.get(url + 'welcome.jpg', handleWelcomeImageRequest);
        app.get(url + 'welcome.png', handleWelcomeImageRequest);
    };

    return obj;
};
