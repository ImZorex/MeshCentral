/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
Part of MeshCentral (ImZorex fork) — route-group extraction (CHECKLIST P2, slice 3).
Agent-provisioning & file HTTP routes extracted from webserver.js, behavior-preserving.
Handler bodies are VERBATIM (obj->webserver rename only); webserver-private functions
arrive via setupDomain()'s h bag under their original names. The five obj.handleX
assignments are re-published onto the webserver object at Create time so the separate
agent-port server registrations (obj.agentapp.get) keep resolving unchanged.
*/

'use strict';

module.exports.Create = function (webserver, args, parent) {
    var obj = { webserver: webserver, args: args, parent: parent };
    var H = null;

    function checkUserIpAddress() { return H.checkUserIpAddress.apply(null, arguments); }

    function getDomain() { return H.getDomain.apply(null, arguments); }

    function setContentDispositionHeader() { return H.setContentDispositionHeader.apply(null, arguments); }

    function getMshFromRequest() { return H.getMshFromRequest.apply(null, arguments); }

    function getAgentFileHash() { return H.getAgentFileHash.apply(null, arguments); }

    function getRandomPassword() { return H.getRandomPassword.apply(null, arguments); }

    function checkAgentColorString() { return H.checkAgentColorString.apply(null, arguments); }

    function checkAuthCookie() { return H.checkAuthCookie.apply(null, arguments); }

    function isDeviceShareGuestCookie() { return H.isDeviceShareGuestCookie.apply(null, arguments); }

    function resolveSafeUploadTempPath() { return H.resolveSafeUploadTempPath.apply(null, arguments); }
    // Handle a request to download a mesh agent
    function handleMeshAgentRequest (req, res) {
        var domain = getDomain(req, res);
        if (domain == null) { parent.debug('web', 'handleRootRequest: invalid domain.'); try { res.sendStatus(404); } catch (ex) { } return; }

        // If required, check if this user has rights to do this
        if ((webserver.parent.config.settings != null) && ((webserver.parent.config.settings.lockagentdownload == true) || (domain.lockagentdownload == true)) && (req.session.userid == null)) {
            // Agents fetching their own update have no session, the agentupdate command gives them a cookie instead
            var updatecookie = webserver.parent.decodeCookie(req.query.auth, webserver.parent.loginCookieEncryptionKey, 10); // 10 minute timeout, covers the agent's download retries
            if ((updatecookie == null) || (updatecookie.a != 'aupd') || (req.query.id == null) || (updatecookie.i != req.query.id)) { res.sendStatus(401); return; }
        }

        if ((req.query.meshinstall != null) && (req.query.id != null)) {
            if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { try { res.sendStatus(404); } catch (ex) { } return; } // Check 3FA URL key

            // Send meshagent with included self installer for a specific platform back
            // Start by getting the .msh for this request
            var meshsettings = getMshFromRequest(req, res, domain);
            if (meshsettings == null) { try { res.sendStatus(401); } catch (ex) { } return; }

            // Get the interactive install script, this only works for non-Windows agents
            var agentid = parseInt(req.query.meshinstall);
            var argentInfo = webserver.parent.meshAgentBinaries[agentid];
            if (domain.meshAgentBinaries && domain.meshAgentBinaries[agentid]) { argentInfo = domain.meshAgentBinaries[agentid]; }
            var scriptInfo = webserver.parent.meshAgentInstallScripts[6];
            if ((argentInfo == null) || (scriptInfo == null) || (argentInfo.platform == 'win32')) { try { res.sendStatus(404); } catch (ex) { } return; }

            // Change the .msh file into JSON format and merge it into the install script
            var tokens, msh = {}, meshsettingslines = meshsettings.split('\r').join('').split('\n');
            for (var i in meshsettingslines) { tokens = meshsettingslines[i].split('='); if (tokens.length == 2) { msh[tokens[0]] = tokens[1]; } }
            var js = scriptInfo.data.replace('var msh = {};', 'var msh = ' + JSON.stringify(msh) + ';');

            // Get the agent filename
            var meshagentFilename = 'meshagent';
            if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.filename == 'string')) { meshagentFilename = domain.agentcustomization.filename; }

            setContentDispositionHeader(res, 'application/octet-stream', meshagentFilename, null, 'meshagent');
            if (argentInfo.mtime != null) { res.setHeader('Last-Modified', argentInfo.mtime.toUTCString()); }
            res.statusCode = 200;
            webserver.parent.exeHandler.streamExeWithJavaScript({ platform: argentInfo.platform, sourceFileName: argentInfo.path, destinationStream: res, js: Buffer.from(js, 'utf8'), peinfo: argentInfo.pe });
        } else if (req.query.id != null) {
            // Send a specific mesh agent back
            var argentInfo = webserver.parent.meshAgentBinaries[req.query.id];
            if (domain.meshAgentBinaries && domain.meshAgentBinaries[req.query.id]) { argentInfo = domain.meshAgentBinaries[req.query.id]; }
            if (argentInfo == null) { try { res.sendStatus(404); } catch (ex) { } return; }

            // Download PDB debug files, only allowed for administrator or accounts with agent dump access
            if (req.query.pdb == 1) {
                if ((req.session == null) || (req.session.userid == null)) { try { res.sendStatus(404); } catch (ex) { } return; }
                var user = webserver.users[req.session.userid];
                if (user == null) { try { res.sendStatus(404); } catch (ex) { } return; }
                if ((user != null) && ((user.siteadmin == 0xFFFFFFFF) || ((Array.isArray(webserver.parent.config.settings.agentcoredumpusers)) && (webserver.parent.config.settings.agentcoredumpusers.indexOf(user._id) >= 0)))) {
                    if (argentInfo.id == 3) {
                        setContentDispositionHeader(res, 'application/octet-stream', 'MeshService.pdb', null, 'MeshService.pdb');
                        if (argentInfo.mtime != null) { res.setHeader('Last-Modified', argentInfo.mtime.toUTCString()); }
                        try { res.sendFile(argentInfo.path.split('MeshService-signed.exe').join('MeshService.pdb')); } catch (ex) { }
                        return;
                    }
                    if (argentInfo.id == 4) {
                        setContentDispositionHeader(res, 'application/octet-stream', 'MeshService64.pdb', null, 'MeshService64.pdb');
                        if (argentInfo.mtime != null) { res.setHeader('Last-Modified', argentInfo.mtime.toUTCString()); }
                        try { res.sendFile(argentInfo.path.split('MeshService64-signed.exe').join('MeshService64.pdb')); } catch (ex) { }
                        return;
                    }
                }
                try { res.sendStatus(404); } catch (ex) { }
                return;
            }

            if ((req.query.meshid == null) || (argentInfo.platform != 'win32')) {
                // Get the agent filename
                var meshagentFilename = argentInfo.rname;
                if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.filename == 'string')) { meshagentFilename = domain.agentcustomization.filename; }
                if (argentInfo.rname.endsWith('.apk') && !meshagentFilename.endsWith('.apk')) { meshagentFilename = meshagentFilename + '.apk'; }
                if (argentInfo.mtime != null) { res.setHeader('Last-Modified', argentInfo.mtime.toUTCString()); }
                if (req.query.zip == 1) { if (argentInfo.zdata != null) { setContentDispositionHeader(res, 'application/octet-stream', meshagentFilename + '.zip', null, 'meshagent.zip'); res.send(argentInfo.zdata); } else { try { res.sendStatus(404); } catch (ex) { } } return; } // Send compressed agent
                setContentDispositionHeader(res, 'application/octet-stream', meshagentFilename, null, 'meshagent');
                // The copy in memory can carry a random msh in its certificate table, raw=1 asks for the file as signed
                if ((argentInfo.data == null) || (req.query.raw == 1)) { res.sendFile(argentInfo.path); } else { res.send(argentInfo.data); }
                return;
            } else {
                // Check if the meshid is a time limited, encrypted cookie
                var meshcookie = webserver.parent.decodeCookie(req.query.meshid, webserver.parent.invitationLinkEncryptionKey);
                if ((meshcookie != null) && (meshcookie.m != null)) { req.query.meshid = meshcookie.m; }

                // We are going to embed the .msh file into the Windows executable (signed or not).
                // First, fetch the mesh object to build the .msh file
                var mesh = webserver.meshes['mesh/' + domain.id + '/' + req.query.meshid];
                if (mesh == null) { try { res.sendStatus(401); } catch (ex) { } return; }

                // If required, check if this user has rights to do this
                if ((webserver.parent.config.settings != null) && ((webserver.parent.config.settings.lockagentdownload == true) || (domain.lockagentdownload == true))) {
                    if ((domain.id != mesh.domain) || ((webserver.GetMeshRights(req.session.userid, mesh) & 1) == 0)) { try { res.sendStatus(401); } catch (ex) { } return; }
                }

                var meshidhex = webserver.common.agentMeshIdHex(req.query.meshid);
                var serveridhex = Buffer.from(webserver.agentCertificateHashBase64.replace(/\@/g, '+').replace(/\$/g, '/'), 'base64').toString('hex').toUpperCase();
                var httpsPort = ((webserver.args.aliasport == null) ? webserver.args.port : webserver.args.aliasport); // Use HTTPS alias port if specified
                if (webserver.args.agentport != null) { httpsPort = webserver.args.agentport; } // If an agent only port is enabled, use that.
                if (webserver.args.agentaliasport != null) { httpsPort = webserver.args.agentaliasport; } // If an agent alias port is specified, use that.

                // Prepare a mesh agent file name using the device group name.
                var meshfilename = mesh.name
                meshfilename = meshfilename.split('\\').join('').split('/').join('').split(':').join('').split('*').join('').split('?').join('').split('"').join('').split('<').join('').split('>').join('').split('|').join('').split(' ').join('').split('\'').join('');
                if (argentInfo.rname.endsWith('.exe')) { meshfilename = argentInfo.rname.substring(0, argentInfo.rname.length - 4) + '-' + meshfilename + '.exe'; } else { meshfilename = argentInfo.rname + '-' + meshfilename; }

                // Customize the mesh agent file name
                if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.filename == 'string')) {
                    meshfilename = meshfilename.split('meshagent').join(domain.agentcustomization.filename).split('MeshAgent').join(domain.agentcustomization.filename);
                }

                // Get the agent connection server name
                var serverName = webserver.getWebServerName(domain, req);
                if (typeof webserver.args.agentaliasdns == 'string') { serverName = webserver.args.agentaliasdns; }

                // Build the agent connection URL. If we are using a sub-domain or one with a DNS, we need to craft the URL correctly.
                var xdomain = (domain.dns == null) ? domain.id : '';
                if (xdomain != '') xdomain += '/';
                var meshsettings = '';
                if (req.query.ac != '4') { // If MeshCentral Assistant Monitor Mode, DONT INCLUDE SERVER DETAILS!
                    meshsettings += '\r\nMeshName=' + mesh.name + '\r\nMeshType=' + mesh.mtype + '\r\nMeshID=0x' + meshidhex + '\r\nServerID=' + serveridhex + '\r\n';
                    if (webserver.args.lanonly != true) { meshsettings += 'MeshServer=wss://' + serverName + ':' + httpsPort + '/' + xdomain + 'agent.ashx\r\n'; } else {
                        meshsettings += 'MeshServer=local\r\n';
                        if ((webserver.args.localdiscovery != null) && (typeof webserver.args.localdiscovery.key == 'string') && (webserver.args.localdiscovery.key.length > 0)) { meshsettings += 'DiscoveryKey=' + webserver.args.localdiscovery.key + '\r\n'; }
                    }
                    if ((req.query.tag != null) && (typeof req.query.tag == 'string') && (webserver.common.isAlphaNumeric(req.query.tag) == true)) { meshsettings += 'Tag=' + encodeURIComponent(req.query.tag) + '\r\n'; }
                    { const iflags = (function(){ const q = req.query.installflags; if (q != null && q !== 0 && parseInt(q) == q) return parseInt(q); if (mesh != null && mesh.agentPolicy != null && mesh.agentPolicy.installflags != null) return mesh.agentPolicy.installflags; return null; })(); if (iflags != null) { meshsettings += 'InstallFlags=' + iflags + '\r\n'; } }
                }
                if (req.query.id == '10006') { // Assistant settings and customizations
                    if ((req.query.ac != null)) { meshsettings += 'AutoConnect=' + req.query.ac + '\r\n'; } // Set MeshCentral Assistant flags if needed. 0x01 = Always Connected, 0x02 = Not System Tray
                    if (webserver.args.assistantconfig) { for (var i in webserver.args.assistantconfig) { meshsettings += webserver.args.assistantconfig[i] + '\r\n'; } }
                    if (domain.assistantconfig) { for (var i in domain.assistantconfig) { meshsettings += domain.assistantconfig[i] + '\r\n'; } }
                    if ((domain.assistantnoproxy === true) || (webserver.args.lanonly == true)) { meshsettings += 'ignoreProxyFile=1\r\n'; }
                    if ((domain.assistantcustomization != null) && (typeof domain.assistantcustomization == 'object')) {
                        if (typeof domain.assistantcustomization.title == 'string') { meshsettings += 'Title=' + domain.assistantcustomization.title + '\r\n'; }
                        if (typeof domain.assistantcustomization.image == 'string') {
                            try { meshsettings += 'Image=' + Buffer.from(webserver.fs.readFileSync(parent.getConfigFilePath(domain.assistantcustomization.image)), 'binary').toString('base64') + '\r\n'; } catch (ex) { console.log(ex); }
                        }
                        if (req.query.ac != '4') {
                            // Send with custom filename followed by device group name
                            if (typeof domain.assistantcustomization.filename == 'string') { meshfilename = meshfilename.split('MeshCentralAssistant').join(domain.assistantcustomization.filename); }
                        } else {
                            // Send with custom filename, no device group name
                            if (typeof domain.assistantcustomization.filename == 'string') { meshfilename = domain.assistantcustomization.filename + '.exe'; } else { meshfilename = 'MeshCentralAssistant.exe'; }
                        }
                    }
                } else { // Add agent customization, not for Assistant
                    if (webserver.args.agentconfig) { for (var i in webserver.args.agentconfig) { meshsettings += webserver.args.agentconfig[i] + '\r\n'; } }
                    if (domain.agentconfig) { for (var i in domain.agentconfig) { meshsettings += domain.agentconfig[i] + '\r\n'; } }
                    if ((domain.agentnoproxy === true) || (webserver.args.lanonly == true)) { meshsettings += 'ignoreProxyFile=1\r\n'; }
                    if (domain.agentcustomization != null) {
                        if (domain.agentcustomization.displayname != null) { meshsettings += 'displayName=' + domain.agentcustomization.displayname + '\r\n'; }
                        if (domain.agentcustomization.description != null) { meshsettings += 'description=' + domain.agentcustomization.description + '\r\n'; }
                        if (domain.agentcustomization.companyname != null) { meshsettings += 'companyName=' + domain.agentcustomization.companyname + '\r\n'; }
                        if (domain.agentcustomization.servicename != null) { meshsettings += 'meshServiceName=' + domain.agentcustomization.servicename + '\r\n'; }
                        if (domain.agentcustomization.filename != null) { meshsettings += 'fileName=' + domain.agentcustomization.filename + '\r\n'; }
                        if (domain.agentcustomization.image != null) { meshsettings += 'image=' + domain.agentcustomization.image + '\r\n'; }
                        if (domain.agentcustomization.foregroundcolor != null) { meshsettings += checkAgentColorString('foreground=', domain.agentcustomization.foregroundcolor); }
                        if (domain.agentcustomization.backgroundcolor != null) { meshsettings += checkAgentColorString('background=', domain.agentcustomization.backgroundcolor); }
                    }
                    if (domain.agentTranslations != null) { meshsettings += 'translation=' + domain.agentTranslations + '\r\n'; } // Translation strings, not for MeshCentral Assistant
                }
                setContentDispositionHeader(res, 'application/octet-stream', meshfilename, null, argentInfo.rname);
                if (argentInfo.mtime != null) { res.setHeader('Last-Modified', argentInfo.mtime.toUTCString()); }
                if (domain.meshAgentBinaries && domain.meshAgentBinaries[req.query.id]) {
                    webserver.parent.exeHandler.streamExeWithMeshPolicy({ platform: 'win32', sourceFileName: domain.meshAgentBinaries[req.query.id].path, destinationStream: res, msh: meshsettings, peinfo: domain.meshAgentBinaries[req.query.id].pe });
                } else {
                    webserver.parent.exeHandler.streamExeWithMeshPolicy({ platform: 'win32', sourceFileName: webserver.parent.meshAgentBinaries[req.query.id].path, destinationStream: res, msh: meshsettings, peinfo: webserver.parent.meshAgentBinaries[req.query.id].pe });
                }
                return;
            }
        } else if (req.query.script != null) {
            if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { try { res.sendStatus(404); } catch (ex) { } return; } // Check 3FA URL key

            // Send a specific mesh install script back
            var scriptInfo = webserver.parent.meshAgentInstallScripts[req.query.script];
            if (scriptInfo == null) { try { res.sendStatus(404); } catch (ex) { } return; }
            setContentDispositionHeader(res, 'application/octet-stream', scriptInfo.rname, null, 'script');
            var data = scriptInfo.data;
            var cmdoptions = { wgetoptionshttp: '', wgetoptionshttps: '', curloptionshttp: '-L ', curloptionshttps: '-L ' }
            if (webserver.isTrustedCert(domain) != true) {
                cmdoptions.wgetoptionshttps += '--no-check-certificate ';
                cmdoptions.curloptionshttps += '-k ';
            }
            if (domain.agentnoproxy === true) {
                cmdoptions.wgetoptionshttp += '--no-proxy ';
                cmdoptions.wgetoptionshttps += '--no-proxy ';
                cmdoptions.curloptionshttp += '--noproxy \'*\' ';
                cmdoptions.curloptionshttps += '--noproxy \'*\' ';
            }
            for (var i in cmdoptions) { data = data.split('{{{' + i + '}}}').join(cmdoptions[i]); }
            res.send(data);
            return;
        } else if (req.query.meshcmd != null) {
            if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { try { res.sendStatus(404); } catch (ex) { } return; } // Check 3FA URL key

            // Send meshcmd for a specific platform back
            var agentid = parseInt(req.query.meshcmd);

            // If the agentid is 3 or 4, check if we have a signed MeshCmd.exe
            if ((agentid == 3) && (webserver.parent.meshAgentBinaries[11000] != null)) { // Signed Windows MeshCmd.exe x86-32
                var stats = null, meshCmdPath = webserver.parent.meshAgentBinaries[11000].path;
                try { stats = webserver.fs.statSync(meshCmdPath); } catch (e) { }
                if ((stats != null)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'meshcmd.exe', null, 'meshcmd');
                    res.sendFile(meshCmdPath); return;
                }
            } else if ((agentid == 4) && (webserver.parent.meshAgentBinaries[11001] != null)) { // Signed Windows MeshCmd64.exe x86-64
                var stats = null, meshCmd64Path = webserver.parent.meshAgentBinaries[11001].path;
                try { stats = webserver.fs.statSync(meshCmd64Path); } catch (e) { }
                if ((stats != null)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'meshcmd.exe', null, 'meshcmd');
                    res.sendFile(meshCmd64Path); return;
                }
            } else if ((agentid == 43) && (webserver.parent.meshAgentBinaries[11002] != null)) { // Signed Windows MeshCmd64.exe ARM-64
                var stats = null, meshCmdAMR64Path = webserver.parent.meshAgentBinaries[11002].path;
                try { stats = webserver.fs.statSync(meshCmdAMR64Path); } catch (e) { }
                if ((stats != null)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'meshcmd-arm64.exe', null, 'meshcmd');
                    res.sendFile(meshCmdAMR64Path); return;
                }
            }

            // No signed agents, we are going to merge a new MeshCmd.
            if (((agentid == 3) || (agentid == 4) || (agentid == 43)) && (webserver.parent.meshAgentBinaries[agentid + 10000] != null)) { agentid += 10000; } // Avoid merging javascript to a signed mesh agent.
            var argentInfo = webserver.parent.meshAgentBinaries[agentid];
            if (domain.meshAgentBinaries && domain.meshAgentBinaries[agentid]) { argentInfo = domain.meshAgentBinaries[agentid]; }
            if ((argentInfo == null) || (webserver.parent.defaultMeshCmd == null)) { try { res.sendStatus(404); } catch (ex) { } return; }
            setContentDispositionHeader(res, 'application/octet-stream', (req.query.meshcmd == 43) ? 'meshcmd-arm64.exe' : 'meshcmd' + ((req.query.meshcmd <= 4) ? '.exe' : ''), null, 'meshcmd');
            res.statusCode = 200;

            if (argentInfo.signedMeshCmdPath != null) {
                // If we have a pre-signed MeshCmd, send that.
                res.sendFile(argentInfo.signedMeshCmdPath);
            } else {
                // Merge JavaScript to a unsigned agent and send that.
                webserver.parent.exeHandler.streamExeWithJavaScript({ platform: argentInfo.platform, sourceFileName: argentInfo.path, destinationStream: res, js: Buffer.from(webserver.parent.defaultMeshCmd, 'utf8'), peinfo: argentInfo.pe });
            }
            return;
        } else if (req.query.meshaction != null) {
            if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { try { res.sendStatus(404); } catch (ex) { } return; } // Check 3FA URL key
            var user = webserver.users[req.session.userid];
            if (user == null) {
                // Check if we have an authentication cookie
                var c = webserver.parent.decodeCookie(req.query.auth, webserver.parent.loginCookieEncryptionKey);
                if (c == null) { try { res.sendStatus(404); } catch (ex) { } return; }

                // Download tools using a cookie
                if (c.download == req.query.meshaction) {
                    if (req.query.meshaction == 'winrouter') {
                        var p = null;
                        if (webserver.parent.meshToolsBinaries['MeshCentralRouter']) { p = webserver.parent.meshToolsBinaries['MeshCentralRouter'].path; }
                        if ((p == null) || (!webserver.fs.existsSync(p))) { p = webserver.parent.getAgentBinaryPath('MeshCentralRouter.exe'); }
                        if (webserver.fs.existsSync(p)) {
                            setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralRouter.exe', null, 'MeshCentralRouter.exe');
                            try { res.sendFile(p); } catch (ex) { }
                        } else { try { res.sendStatus(404); } catch (ex) { } }
                        return;
                    } else if (req.query.meshaction == 'winassistant') {
                        var p = null;
                        if (webserver.parent.meshToolsBinaries['MeshCentralAssistant']) { p = webserver.parent.meshToolsBinaries['MeshCentralAssistant'].path; }
                        if ((p == null) || (!webserver.fs.existsSync(p))) { p = webserver.parent.getAgentBinaryPath('MeshCentralAssistant.exe'); }
                        if (webserver.fs.existsSync(p)) {
                            setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralAssistant.exe', null, 'MeshCentralAssistant.exe');
                            try { res.sendFile(p); } catch (ex) { }
                        } else { try { res.sendStatus(404); } catch (ex) { } }
                        return;
                    } else if (req.query.meshaction == 'macrouter') {
                        var p = null;
                        if (webserver.parent.meshToolsBinaries['MeshCentralRouterMacOS']) { p = webserver.parent.meshToolsBinaries['MeshCentralRouterMacOS'].path; }
                        if ((p == null) || (!webserver.fs.existsSync(p))) { p = webserver.parent.getAgentBinaryPath('MeshCentralRouter.dmg'); }
                        if (webserver.fs.existsSync(p)) {
                            setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralRouter.dmg', null, 'MeshCentralRouter.dmg');
                            try { res.sendFile(p); } catch (ex) { }
                        } else { try { res.sendStatus(404); } catch (ex) { } }
                        return;
                    }
                    return;
                }

                // Check if the cookie authenticates a user
                if (c.userid == null) { try { res.sendStatus(404); } catch (ex) { } return; }
                user = webserver.users[c.userid];
                if (user == null) { try { res.sendStatus(404); } catch (ex) { } return; }
            }
            if ((req.query.meshaction == 'route') && (req.query.nodeid != null)) {
                var nodeIdSplit = req.query.nodeid.split('/');
                if ((nodeIdSplit[0] != 'node') || (nodeIdSplit[1] != domain.id)) { try { res.sendStatus(401); } catch (ex) { } return; }
                webserver.db.Get(req.query.nodeid, function (err, nodes) {
                    if ((err != null) || (nodes.length != 1)) { try { res.sendStatus(401); } catch (ex) { } return; }
                    var node = nodes[0];

                    // Create the meshaction.txt file for meshcmd.exe
                    var meshaction = {
                        action: req.query.meshaction,
                        localPort: 1234,
                        remoteName: node.name,
                        remoteNodeId: node._id,
                        remoteTarget: null,
                        remotePort: 3389,
                        username: '',
                        password: '',
                        serverId: webserver.agentCertificateHashHex.toUpperCase(), // SHA384 of server HTTPS public key
                        serverHttpsHash: Buffer.from(webserver.webCertificateHashs[domain.id], 'binary').toString('hex').toUpperCase(), // SHA384 of server HTTPS certificate
                        debugLevel: 0
                    };
                    if (user != null) { meshaction.username = user.name; }
                    if (req.query.key != null) { meshaction.loginKey = req.query.key; }
                    var httpsPort = ((webserver.args.aliasport == null) ? webserver.args.port : webserver.args.aliasport); // Use HTTPS alias port is specified
                    if (webserver.args.lanonly != true) { meshaction.serverUrl = 'wss://' + webserver.getWebServerName(domain, req) + ':' + httpsPort + '/' + ((domain.id == '') ? '' : (domain.id + '/')) + 'meshrelay.ashx'; }

                    setContentDispositionHeader(res, 'application/octet-stream', 'meshaction.txt', null, 'meshaction.txt');
                    res.send(JSON.stringify(meshaction, null, ' '));
                    return;
                });
            } else if (req.query.meshaction == 'generic') {
                var meshaction = {
                    username: user.name,
                    password: '',
                    serverId: webserver.agentCertificateHashHex.toUpperCase(), // SHA384 of server HTTPS public key
                    serverHttpsHash: Buffer.from(webserver.webCertificateHashs[domain.id], 'binary').toString('hex').toUpperCase(), // SHA384 of server HTTPS certificate
                    debugLevel: 0
                };
                if (user != null) { meshaction.username = user.name; }
                if (req.query.key != null) { meshaction.loginKey = req.query.key; }
                var httpsPort = ((webserver.args.aliasport == null) ? webserver.args.port : webserver.args.aliasport); // Use HTTPS alias port is specified
                if (webserver.args.lanonly != true) { meshaction.serverUrl = 'wss://' + webserver.getWebServerName(domain, req) + ':' + httpsPort + '/' + ((domain.id == '') ? '' : ('/' + domain.id)) + 'meshrelay.ashx'; }
                setContentDispositionHeader(res, 'application/octet-stream', 'meshaction.txt', null, 'meshaction.txt');
                res.send(JSON.stringify(meshaction, null, ' '));
                return;
            } else if (req.query.meshaction == 'winrouter') {
                var p = null;
                if (parent.meshToolsBinaries['MeshCentralRouter']) { p = parent.meshToolsBinaries['MeshCentralRouter'].path; }
                if ((p == null) || !webserver.fs.existsSync(p)) { p = webserver.parent.getAgentBinaryPath('MeshCentralRouter.exe'); }
                if (webserver.fs.existsSync(p)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralRouter.exe', null, 'MeshCentralRouter.exe');
                    try { res.sendFile(p); } catch (ex) { }
                } else { try { res.sendStatus(404); } catch (ex) { } }
                return;
            } else if (req.query.meshaction == 'winassistant') {
                var p = null;
                if (parent.meshToolsBinaries['MeshCentralAssistant']) { p = parent.meshToolsBinaries['MeshCentralAssistant'].path; }
                if ((p == null) || !webserver.fs.existsSync(p)) { p = webserver.parent.getAgentBinaryPath('MeshCentralAssistant.exe'); }
                if (webserver.fs.existsSync(p)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralAssistant.exe', null, 'MeshCentralAssistant.exe');
                    try { res.sendFile(p); } catch (ex) { }
                } else { try { res.sendStatus(404); } catch (ex) { } }
                return;
            } else if (req.query.meshaction == 'macrouter') {
                var p = null;
                if (parent.meshToolsBinaries['MeshCentralRouterMacOS']) { p = parent.meshToolsBinaries['MeshCentralRouterMacOS'].path; }
                if ((p == null) || !webserver.fs.existsSync(p)) { p = webserver.parent.getAgentBinaryPath('MeshCentralRouter.dmg'); }
                if (webserver.fs.existsSync(p)) {
                    setContentDispositionHeader(res, 'application/octet-stream', 'MeshCentralRouter.dmg', null, 'MeshCentralRouter.dmg');
                    try { res.sendFile(p); } catch (ex) { }
                } else { try { res.sendStatus(404); } catch (ex) { } }
                return;
            } else {
                try { res.sendStatus(401); } catch (ex) { }
                return;
            }
        } else {
            domain = checkUserIpAddress(req, res); // Recheck the domain to apply user IP filtering.
            if (domain == null) return;
            if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { try { res.sendStatus(404); } catch (ex) { } return; } // Check 3FA URL key
            if ((req.session == null) || (req.session.userid == null)) { try { res.sendStatus(404); } catch (ex) { } return; }
            var user = null, coreDumpsAllowed = false;
            if (typeof req.session.userid == 'string') { user = webserver.users[req.session.userid]; }
            if (user == null) { try { res.sendStatus(404); } catch (ex) { } return; }

            // Check if this user has access to agent core dumps
            if ((webserver.parent.config.settings.agentcoredump === true) && ((user.siteadmin == 0xFFFFFFFF) || ((Array.isArray(webserver.parent.config.settings.agentcoredumpusers)) && (webserver.parent.config.settings.agentcoredumpusers.indexOf(user._id) >= 0)))) {
                coreDumpsAllowed = true;

                if ((req.query.dldump != null) && webserver.common.IsFilenameValid(req.query.dldump)) {
                    // Download a dump file
                    var dumpFile = webserver.path.join(parent.datapath, '..', 'meshcentral-coredumps', req.query.dldump);
                    if (webserver.fs.existsSync(dumpFile)) {
                        setContentDispositionHeader(res, 'application/octet-stream', req.query.dldump, null, 'file.bin');
                        res.sendFile(dumpFile); return;
                    } else {
                        try { res.sendStatus(404); } catch (ex) { } return;
                    }
                }

                if ((req.query.deldump != null) && webserver.common.IsFilenameValid(req.query.deldump)) {
                    // Delete a dump file
                    try { webserver.fs.unlinkSync(webserver.path.join(parent.datapath, '..', 'meshcentral-coredumps', req.query.deldump)); } catch (ex) { console.log(ex); }
                }

                if ((req.query.dumps != null) || (req.query.deldump != null)) {
                    // Send list of agent core dumps
                    var response = '<html><head><title>Mesh Agents Core Dumps</title><style>table,th,td { border:1px solid black;border-collapse:collapse;padding:3px; }</style></head><body style=overflow:auto><table>';
                    response += '<tr style="background-color:lightgray"><th>ID</th><th>Upload Date</th><th>Description</th><th>Current</th><th>Dump</th><th>Size</th><th>Agent</th><th>Agent SHA384</th><th>NodeID</th><th></th></tr>';

                    var coreDumpPath = webserver.path.join(parent.datapath, '..', 'meshcentral-coredumps');
                    if (webserver.fs.existsSync(coreDumpPath)) {
                        var files = webserver.fs.readdirSync(coreDumpPath);
                        var coredumps = [];
                        for (var i in files) {
                            var file = files[i];
                            if (file.endsWith('.dmp')) {
                                var fileSplit = file.substring(0, file.length - 4).split('-');
                                if (fileSplit.length == 3) {
                                    var agentid = parseInt(fileSplit[0]);
                                    if ((isNaN(agentid) == false) && (webserver.parent.meshAgentBinaries[agentid] != null)) {
                                        var agentinfo = webserver.parent.meshAgentBinaries[agentid];
                                        if (domain.meshAgentBinaries && domain.meshAgentBinaries[agentid]) { argentInfo = domain.meshAgentBinaries[agentid]; }
                                        var filestats = webserver.fs.statSync(webserver.path.join(parent.datapath, '..', 'meshcentral-coredumps', file));
                                        coredumps.push({
                                            fileSplit: fileSplit,
                                            agentinfo: agentinfo,
                                            filestats: filestats,
                                            currentAgent: agentinfo.hashhex.startsWith(fileSplit[1].toLowerCase()),
                                            downloadUrl: req.originalUrl.split('?')[0] + '?dldump=' + file + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : ''),
                                            deleteUrl: req.originalUrl.split('?')[0] + '?deldump=' + file + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : ''),
                                            agentUrl: req.originalUrl.split('?')[0] + '?id=' + agentinfo.id + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : ''),
                                            time: new Date(filestats.ctime)
                                        });
                                    }
                                }
                            }
                        }
                        coredumps.sort(function (a, b) { if (a.time > b.time) return -1; if (a.time < b.time) return 1; return 0; });
                        for (var i in coredumps) {
                            var d = coredumps[i];
                            response += '<tr><td>' + d.agentinfo.id + '</td><td>' + d.time.toDateString().split(' ').join('&nbsp;') + '</td><td>' + d.agentinfo.desc.split(' ').join('&nbsp;') + '</td>';
                            response += '<td style=text-align:center>' + d.currentAgent + '</td><td><a download href="' + d.downloadUrl + '">Download</a></td><td style=text-align:right>' + d.filestats.size + '</td>';
                            if (d.currentAgent) { response += '<td><a download href="' + d.agentUrl + '">Download</a></td>'; } else { response += '<td></td>'; }
                            response += '<td>' + d.fileSplit[1].toLowerCase() + '</td><td>' + d.fileSplit[2] + '</td><td><a href="' + d.deleteUrl + '">Delete</a></td></tr>';
                        }
                    }
                    response += '</table><a href="' + req.originalUrl.split('?')[0] + (req.query.key ? ('?key=' + encodeURIComponent(req.query.key)) : '') + '">Mesh Agents</a></body></html>';
                    res.send(response);
                    return;
                }
            }

            if (req.query.cores != null) {
                // Send list of agent cores
                var response = '<html><head><title>Mesh Agents Cores</title><style>table,th,td { border:1px solid black;border-collapse:collapse;padding:3px; }</style></head><body style=overflow:auto><table>';
                response += '<tr style="background-color:lightgray"><th>Name</th><th>Size</th><th>Comp</th><th>Decompressed Hash SHA384</th></tr>';
                for (var i in parent.defaultMeshCores) {
                    response += '<tr><td>' + i.split(' ').join('&nbsp;') + '</td><td style="text-align:right"><a download href="/meshagents?dlcore=' + i + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">' + parent.defaultMeshCores[i].length + '</a></td><td style="text-align:right">' + ((parent.defaultMeshCoresDeflate[i] != null) ? ('<a download href="/meshagents?dlccore=' + i + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">' + parent.defaultMeshCoresDeflate[i].length + '</a>') : '') + '</td><td>' + Buffer.from(parent.defaultMeshCoresHash[i], 'binary').toString('hex') + '</td></tr>';
                }
                response += '</table><a href="' + req.originalUrl.split('?')[0] + (req.query.key ? ('?key=' + encodeURIComponent(req.query.key)) : '') + '">Mesh Agents</a></body></html>';
                res.send(response);
                return;
            }

            if (req.query.dlcore != null) {
                // Download mesh core
                var bin = parent.defaultMeshCores[req.query.dlcore];
                if ((bin == null) || (bin.length < 5)) { try { res.sendStatus(404); } catch (ex) { } return; }
                setContentDispositionHeader(res, 'application/octet-stream', encodeURIComponent(req.query.dlcore) + '.js', null, 'meshcore.js');
                res.send(bin.slice(4));
                return;
            }

            if (req.query.dlccore != null) {
                // Download compressed mesh core
                var bin = parent.defaultMeshCoresDeflate[req.query.dlccore];
                if (bin == null) { try { res.sendStatus(404); } catch (ex) { } return; }
                setContentDispositionHeader(res, 'application/octet-stream', req.query.dlccore + '.js.deflate', null, 'meshcore.js.deflate');
                res.send(bin);
                return;
            }

            // Send a list of available mesh agents
            var response = '<html><head><title>Mesh Agents</title><style>table,th,td { border:1px solid black;border-collapse:collapse;padding:3px; }</style></head><body style=overflow:auto><table>';
            response += '<tr style="background-color:lightgray"><th>ID</th><th>Description</th><th>Link</th><th>Size</th><th>SHA384</th><th>MeshCmd</th></tr>';
            var originalUrl = req.originalUrl.split('?')[0];
            for (var agentid in webserver.parent.meshAgentBinaries) {
                if ((agentid >= 10000) && (agentid != 10005)) continue;
                var agentinfo = webserver.parent.meshAgentBinaries[agentid];
                if (domain.meshAgentBinaries && domain.meshAgentBinaries[agentid]) { argentInfo = domain.meshAgentBinaries[agentid]; }
                response += '<tr><td>' + agentinfo.id + '</td><td>' + agentinfo.desc.split(' ').join('&nbsp;') + '</td>';
                response += '<td><a download href="' + originalUrl + '?id=' + agentinfo.id + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">' + agentinfo.rname + '</a>';
                if ((user.siteadmin == 0xFFFFFFFF) || ((Array.isArray(webserver.parent.config.settings.agentcoredumpusers)) && (webserver.parent.config.settings.agentcoredumpusers.indexOf(user._id) >= 0))) {
                    if ((agentid == 3) || (agentid == 4)) { response += ', <a download href="' + originalUrl + '?id=' + agentinfo.id + '&pdb=1' + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">PDB</a>'; }
                }
                if (agentinfo.zdata != null) { response += ', <a download href="' + originalUrl + '?id=' + agentinfo.id + '&zip=1' + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">ZIP</a>'; }
                response += '</td>';
                response += '<td>' + agentinfo.size + '</td><td>' + agentinfo.hashhex + '</td>';
                response += '<td><a download href="' + originalUrl + '?meshcmd=' + agentinfo.id + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">' + agentinfo.rname.replace('agent', 'cmd') + '</a></td></tr>';
            }
            response += '</table>';
            response += '<a href="' + originalUrl + '?cores=1' + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">MeshCores</a> ';
            if (coreDumpsAllowed) { response += '<a href="' + originalUrl + '?dumps=1' + (req.query.key ? ('&key=' + encodeURIComponent(req.query.key)) : '') + '">MeshAgent Crash Dumps</a>'; }
            response += '</body></html>';
            res.send(response);
            return;
        }
    };

    // Create a OSX mesh agent installer
    function handleMeshOsxAgentRequest (req, res) {
        const domain = getDomain(req, res);
        if (domain == null) { parent.debug('web', 'handleRootRequest: invalid domain.'); try { res.sendStatus(404); } catch (ex) { } return; }
        if (req.query.id == null) { res.sendStatus(404); return; }

        // If required, check if this user has rights to do this
        if ((webserver.parent.config.settings != null) && ((webserver.parent.config.settings.lockagentdownload == true) || (domain.lockagentdownload == true)) && (req.session.userid == null)) { res.sendStatus(401); return; }

        // Send a specific mesh agent back
        var argentInfo = webserver.parent.meshAgentBinaries[req.query.id];
        if (domain.meshAgentBinaries && domain.meshAgentBinaries[req.query.id]) { argentInfo = domain.meshAgentBinaries[req.query.id]; }
        if ((argentInfo == null) || (req.query.meshid == null)) { res.sendStatus(404); return; }

        // Check if the meshid is a time limited, encrypted cookie
        var meshcookie = webserver.parent.decodeCookie(req.query.meshid, webserver.parent.invitationLinkEncryptionKey);
        if ((meshcookie != null) && (meshcookie.m != null)) { req.query.meshid = meshcookie.m; }

        // We are going to embed the .msh file into the Windows executable (signed or not).
        // First, fetch the mesh object to build the .msh file
        var mesh = webserver.meshes['mesh/' + domain.id + '/' + req.query.meshid];
        if (mesh == null) { res.sendStatus(401); return; }

        // If required, check if this user has rights to do this
        if ((webserver.parent.config.settings != null) && ((webserver.parent.config.settings.lockagentdownload == true) || (domain.lockagentdownload == true))) {
            if ((domain.id != mesh.domain) || ((webserver.GetMeshRights(req.session.userid, mesh) & 1) == 0)) { res.sendStatus(401); return; }
        }

        var meshidhex = webserver.common.agentMeshIdHex(req.query.meshid);
        var serveridhex = Buffer.from(webserver.agentCertificateHashBase64.replace(/\@/g, '+').replace(/\$/g, '/'), 'base64').toString('hex').toUpperCase();

        // Get the agent connection server name
        var serverName = webserver.getWebServerName(domain, req);
        if (typeof webserver.args.agentaliasdns == 'string') { serverName = webserver.args.agentaliasdns; }

        // Build the agent connection URL. If we are using a sub-domain or one with a DNS, we need to craft the URL correctly.
        var xdomain = (domain.dns == null) ? domain.id : '';
        if (xdomain != '') xdomain += '/';
        var meshsettings = '\r\nMeshName=' + mesh.name + '\r\nMeshType=' + mesh.mtype + '\r\nMeshID=0x' + meshidhex + '\r\nServerID=' + serveridhex + '\r\n';
        var httpsPort = ((webserver.args.aliasport == null) ? webserver.args.port : webserver.args.aliasport); // Use HTTPS alias port is specified
        if (webserver.args.agentport != null) { httpsPort = webserver.args.agentport; } // If an agent only port is enabled, use that.
        if (webserver.args.agentaliasport != null) { httpsPort = webserver.args.agentaliasport; } // If an agent alias port is specified, use that.
        if (webserver.args.lanonly != true) { meshsettings += 'MeshServer=wss://' + serverName + ':' + httpsPort + '/' + xdomain + 'agent.ashx\r\n'; } else {
            meshsettings += 'MeshServer=local\r\n';
            if ((webserver.args.localdiscovery != null) && (typeof webserver.args.localdiscovery.key == 'string') && (webserver.args.localdiscovery.key.length > 0)) { meshsettings += 'DiscoveryKey=' + webserver.args.localdiscovery.key + '\r\n'; }
        }
        if ((req.query.tag != null) && (typeof req.query.tag == 'string') && (webserver.common.isAlphaNumeric(req.query.tag) == true)) { meshsettings += 'Tag=' + encodeURIComponent(req.query.tag) + '\r\n'; }
        { const iflags = (function(){ const q = req.query.installflags; if (q != null && q !== 0 && parseInt(q) == q) return parseInt(q); if (mesh != null && mesh.agentPolicy != null && mesh.agentPolicy.installflags != null) return mesh.agentPolicy.installflags; return null; })(); if (iflags != null) { meshsettings += 'InstallFlags=' + iflags + '\r\n'; } }
        if ((domain.agentnoproxy === true) || (webserver.args.lanonly == true)) { meshsettings += 'ignoreProxyFile=1\r\n'; }
        if (webserver.args.agentconfig) { for (var i in webserver.args.agentconfig) { meshsettings += webserver.args.agentconfig[i] + '\r\n'; } }
        if (domain.agentconfig) { for (var i in domain.agentconfig) { meshsettings += domain.agentconfig[i] + '\r\n'; } }
        if (domain.agentcustomization != null) { // Add agent customization
            if (domain.agentcustomization.displayname != null) { meshsettings += 'displayName=' + domain.agentcustomization.displayname + '\r\n'; }
            if (domain.agentcustomization.description != null) { meshsettings += 'description=' + domain.agentcustomization.description + '\r\n'; }
            if (domain.agentcustomization.companyname != null) { meshsettings += 'companyName=' + domain.agentcustomization.companyname + '\r\n'; }
            if (domain.agentcustomization.servicename != null) { meshsettings += 'meshServiceName=' + domain.agentcustomization.servicename + '\r\n'; }
            if (domain.agentcustomization.filename != null) { meshsettings += 'fileName=' + domain.agentcustomization.filename + '\r\n'; }
            if (domain.agentcustomization.image != null) { meshsettings += 'image=' + domain.agentcustomization.image + '\r\n'; }
            if (domain.agentcustomization.foregroundcolor != null) { meshsettings += checkAgentColorString('foreground=', domain.agentcustomization.foregroundcolor); }
            if (domain.agentcustomization.backgroundcolor != null) { meshsettings += checkAgentColorString('background=', domain.agentcustomization.backgroundcolor); }
        }
        if (domain.agentTranslations != null) { meshsettings += 'translation=' + domain.agentTranslations + '\r\n'; }

        // Setup the response output
        // Customize the mesh agent file name
        var meshfilename = 'MeshAgent-' + mesh.name + '.zip';
        var meshexecutablename = 'meshagent';
        var meshpkgname = 'MeshAgent.pkg';
        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.filename == 'string')) {
            meshfilename = meshfilename.split('MeshAgent').join(domain.agentcustomization.filename);
            meshexecutablename = meshexecutablename.split('meshagent').join(domain.agentcustomization.filename);
            meshpkgname = meshpkgname.split('MeshAgent').join(domain.agentcustomization.filename);
        }

        // Customise the mesh agent display name
        var meshdisplayname = 'Mesh Agent';
        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.displayname == 'string')) {
            meshdisplayname = meshdisplayname.split('Mesh Agent').join(domain.agentcustomization.displayname);
        }

        // Customise the mesh agent service name
        var meshservicename = 'meshagent';
        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.servicename == 'string')) {
            meshservicename = meshservicename.split('meshagent').join(domain.agentcustomization.servicename);
        }

        // Customise the mesh agent company name
        var meshcompanyname = 'meshagent';
        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.companyname == 'string')) {
            meshcompanyname = meshcompanyname.split('meshagent').join(domain.agentcustomization.companyname);
        }

        // Set the agent download including the mesh name.
        setContentDispositionHeader(res, 'application/octet-stream', meshfilename, null, 'MeshAgent.zip');

        // Create a flat XAR macOS installer package. Bundle .mpkg installers are rejected by recent macOS versions.
        const macosInstallerOpts = {
            agentPath: argentInfo.path,
            meshSettings: meshsettings,
            meshName: mesh.name.split(']').join('').split('[').join(''), // We can't have ']]' in the string since it will terminate the CDATA.
            executableName: meshexecutablename,
            packageName: meshpkgname,
            displayName: meshdisplayname,
            serviceName: meshservicename,
            companyName: meshcompanyname
        };

        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.macosinstallerimage == 'string')) {
            macosInstallerOpts.backgroundPath = parent.path.join(parent.datapath, domain.agentcustomization.macosinstallerimage);
        }

		require('./macosinstaller').createMacOSInstaller(macosInstallerOpts).then(async function (installer) {
			const { Writable } = require('node:stream');
			const zip = require('@zip.js/zip.js');

			const zipWriter = new zip.ZipWriter(Writable.toWeb(res), { level: 5 });

			await zipWriter.add(
				meshpkgname,
				new zip.Uint8ArrayReader(installer.pkg)
			);

			await zipWriter.add(
				'Uninstall.command',
				(typeof installer.uninstall === 'string')
					? new zip.TextReader(installer.uninstall)
					: new zip.Uint8ArrayReader(installer.uninstall),
				{
					executable: true,
					unixMode: 0o100755
				}
			);

			await zipWriter.close();
		}).catch(function (err) {
			parent.debug('web', 'Failed to build macOS MeshAgent package: ' + err);
			try {
				if (!res.headersSent) {
					res.sendStatus(500);
				} else {
					res.destroy(err);
				}
			} catch (ex) { }
		});
    }

    // Handle a request to download a mesh settings
    function handleMeshSettingsRequest (req, res) {
        const domain = getDomain(req);
        if (domain == null) { return; }
        //if ((domain.id !== '') || (!req.session) || (req.session == null) || (!req.session.userid)) { res.sendStatus(401); return; }

        var meshsettings = getMshFromRequest(req, res, domain);
        if (meshsettings == null) { res.sendStatus(401); return; }

        // Get the agent filename
        var meshagentFilename = 'meshagent';
        if ((domain.agentcustomization != null) && (typeof domain.agentcustomization.filename == 'string')) { meshagentFilename = domain.agentcustomization.filename; }

        setContentDispositionHeader(res, 'application/octet-stream', meshagentFilename + '.msh', null, 'meshagent.msh');
        res.send(meshsettings);
    };

    // Handle a request for the Windows install script of a device group, made to be run with "irm <url> | iex"
    function handleMeshInstallScriptRequest (req, res) {
        const domain = getDomain(req);
        if (domain == null) { return; }
        if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { res.sendStatus(404); return; } // Check 3FA URL key

        // getMshFromRequest() replaces an invitation cookie in req.query.id with the group id, the script needs the value as given
        const meshId = req.query.id;
        if ((typeof meshId != 'string') || (getMshFromRequest(req, res, domain) == null)) { res.sendStatus(401); return; }

        // Every value goes into a single-quoted PowerShell string, so none of them may hold a quote
        const urlValue = function (v) { return encodeURIComponent(v).split('\'').join('%27'); };
        var xdomain = (domain.dns == null) ? domain.id : '';
        if (xdomain != '') xdomain += '/';
        const httpsPort = ((webserver.args.aliasport == null) ? webserver.args.port : webserver.args.aliasport); // Use HTTPS alias port is specified
        const server = 'https://' + webserver.getWebServerName(domain, req) + ((httpsPort != 443) ? (':' + httpsPort) : '') + '/' + xdomain;
        if (/^[A-Za-z0-9.:\/\[\]_-]+$/.test(server) == false) { res.sendStatus(500); return; }

        var settingsQuery = 'id=' + urlValue(meshId);
        if ((typeof req.query.tag == 'string') && (webserver.common.isAlphaNumeric(req.query.tag) == true)) { settingsQuery += '&tag=' + req.query.tag; }
        if ((req.query.installflags != null) && (req.query.installflags != 0) && (parseInt(req.query.installflags) == req.query.installflags)) { settingsQuery += '&installflags=' + parseInt(req.query.installflags); }
        const keyQuery = (typeof req.query.key == 'string') ? ('&key=' + urlValue(req.query.key)) : '';
        const action = (['install', 'connect', 'uninstall'].indexOf(req.query.action) >= 0) ? req.query.action : '';
        const prompt = (req.query.prompt == 1) ? '1' : '';

        var script = null;
        try { script = webserver.fs.readFileSync(webserver.path.join(__dirname, 'agents', 'meshinstall-windows.ps1'), 'utf8'); } catch (ex) { }
        if (script == null) { res.sendStatus(404); return; }
        script = script.split('{{SERVER}}').join(server).split('{{SETTINGSQUERY}}').join(settingsQuery).split('{{KEYQUERY}}').join(keyQuery).split('{{ACTION}}').join(action).split('{{PROMPT}}').join(prompt);
        const archs = [3, 4, 43];
        for (var i in archs) {
            const agentInfo = (domain.meshAgentBinaries && domain.meshAgentBinaries[archs[i]]) ? domain.meshAgentBinaries[archs[i]] : webserver.parent.meshAgentBinaries[archs[i]];
            script = script.split('{{HASH' + archs[i] + '}}').join(getAgentFileHash(agentInfo));
        }

        res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.send(script);
    };

    // Handle a request for power events
    function handleDevicePowerEvents (req, res) {
        const domain = checkUserIpAddress(req, res);
        if (domain == null) { return; }
        if ((domain.loginkey != null) && (domain.loginkey.indexOf(req.query.key) == -1)) { res.sendStatus(404); return; } // Check 3FA URL key
        if ((domain.id !== '') || (!req.session) || (req.session == null) || (!req.session.userid) || (req.query.id == null) || (typeof req.query.id != 'string')) { res.sendStatus(401); return; }
        var x = req.query.id.split('/');
        var user = webserver.users[req.session.userid];
        if ((x.length != 3) || (x[0] != 'node') || (x[1] != domain.id) || (user == null) || (user.links == null)) { res.sendStatus(401); return; }

        webserver.db.Get(req.query.id, function (err, docs) {
            if (docs.length != 1) {
                res.sendStatus(401);
            } else {
                var node = docs[0];

                // Check if we have right to this node
                if (webserver.GetNodeRights(user, node.meshid, node._id) == 0) { res.sendStatus(401); return; }

                // See how we will convert UTC time to local time
                var localTimeOffset = 0;
                var timeConversionSystem = 0;
                if ((req.query.l != null) && (req.query.tz != null)) {
                    timeConversionSystem = 1;
                } else if (req.query.tf != null) {
                    // Get local time offset (bad way)
                    timeConversionSystem = 2;
                    localTimeOffset = parseInt(req.query.tf);
                    if (isNaN(localTimeOffset)) { localTimeOffset = 0; }
                }

                // Get the list of power events and send them
                setContentDispositionHeader(res, 'application/octet-stream', 'powerevents.csv', null, 'powerevents.csv');
                webserver.db.getPowerTimeline(node._id, function (err, docs) {
                    var xevents = ['UTC Time, Local Time, State, Previous State'], prevState = 0;
                    for (var i in docs) {
                        if (docs[i].power != prevState) {
                            var timedoc = docs[i].time;
                            if (typeof timedoc == 'string') {
                                timedoc = new Date(timedoc);
                            }
                            prevState = docs[i].power;
                            var localTime = '';
                            if (timeConversionSystem == 1) { // Good way
                                localTime = new Date(timedoc.getTime()).toLocaleString(req.query.l, { timeZone: req.query.tz })
                            } else if (timeConversionSystem == 2) { // Bad way
                                localTime = new Date(timedoc.getTime() + (localTimeOffset * 60000)).toISOString();
                                localTime = localTime.substring(0, localTime.length - 1);
                            }
                            if (docs[i].oldPower != null) {
                                xevents.push('\"' + timedoc.toISOString() + '\",\"' + localTime + '\",' + docs[i].power + ',' + docs[i].oldPower);
                            } else {
                                xevents.push('\"' + timedoc.toISOString() + '\",\"' + localTime + '\",' + docs[i].power);
                            }
                        }
                    }
                    res.send(xevents.join('\r\n'));
                });
            }
        });
    }

    // Download a file from the server
    function handleDownloadFile(req, res) {
        const domain = checkUserIpAddress(req, res);
        if (domain == null) { return; }
        if ((req.query.link == null) || (req.session == null) || (req.session.userid == null) || (domain == null) || (domain.userQuota == -1)) { res.sendStatus(404); return; }
        const user = webserver.users[req.session.userid];
        if (user == null) { res.sendStatus(404); return; }
        if (webserver.force2factorPending(domain, user, req)) { res.sendStatus(404); return; } // 2FA setup is still required for this account
        const file = webserver.getServerFilePath(user, domain, req.query.link);
        if (file == null) { res.sendStatus(404); return; }
        setContentDispositionHeader(res, 'application/octet-stream', file.name, null, 'file.bin');
        webserver.fs.exists(file.fullpath, function (exists) { if (exists == true) { res.sendFile(file.fullpath); } else { res.sendStatus(404); } });
    }

    function handleUploadFile(req, res) {
        const domain = checkUserIpAddress(req, res);
        if (domain == null) { return; }
        if (domain.userQuota == -1) { res.sendStatus(401); return; }
        var authUserid = null;
        if ((req.session != null) && (typeof req.session.userid == 'string')) { authUserid = req.session.userid; }
        const multiparty = require('multiparty');
        const form = new multiparty.Form();
        form.parse(req, function (err, fields, files) {
            // If an authentication cookie is embedded in the form, use that.
            if ((fields != null) && (fields.auth != null) && (fields.auth.length == 1) && (typeof fields.auth[0] == 'string')) {
                var loginCookie = webserver.parent.decodeCookie(fields.auth[0], webserver.parent.loginCookieEncryptionKey, 60); // 60 minute timeout
                if ((loginCookie != null) && (checkAuthCookie(loginCookie, req) == false)) { loginCookie = null; } // Check cookie IP and session binding.
                if ((loginCookie != null) && isDeviceShareGuestCookie(loginCookie)) { loginCookie = null; } // Device share guest cookies are for relay sessions only.
                if ((loginCookie != null) && (domain.id == loginCookie.domainid)) { authUserid = loginCookie.userid; } // Use cookie authentication
            }
            if (authUserid == null) { res.sendStatus(401); return; }

            // Get the user
            const user = webserver.users[authUserid];
            if ((user == null) || (user.siteadmin & 8) == 0) { res.sendStatus(401); return; } // Check if we have file rights
            if (webserver.force2factorPending(domain, user, req)) { res.sendStatus(401); return; } // 2FA setup is still required for this account

            if ((fields == null) || (fields.link == null) || (fields.link.length != 1)) { /*console.log('UploadFile, Invalid Fields:', fields, files);*/ console.log('err4'); res.sendStatus(404); return; }
            var xfile = null;
            try { xfile = webserver.getServerFilePath(user, domain, decodeURIComponent(fields.link[0])); } catch (ex) { }
            if (xfile == null) { res.sendStatus(404); return; }
            // Get total bytes in the path
            var totalsize = readTotalFileSize(xfile.fullpath);
            if ((xfile.quota == null) || (totalsize < xfile.quota)) { // Check if the quota is not already broken
                if (fields.name != null) {
                    if ((fields.name.length != 1) || (typeof fields.name[0] != 'string') ||
                        (fields.size == null) || (fields.size.length != 1) || (typeof fields.size[0] != 'string') ||
                        (fields.type == null) || (fields.type.length != 1) || (typeof fields.type[0] != 'string') ||
                        (fields.data == null) || (fields.data.length != 1) || (typeof fields.data[0] != 'string')) { res.sendStatus(400); return; }

                    // See if we need to create the folder
                    var domainx = 'domain';
                    if (domain.id.length > 0) { domainx = 'domain-' + usersplit[1]; }
                    try { webserver.fs.mkdirSync(webserver.parent.filespath); } catch (ex) { }
                    try { webserver.fs.mkdirSync(webserver.parent.path.join(webserver.parent.filespath, domainx)); } catch (ex) { }
                    try { webserver.fs.mkdirSync(xfile.fullpath); } catch (ex) { }

                    // Upload method where all the file data is within the fields.
                    var names = fields.name[0].split('*'), sizes = fields.size[0].split('*'), types = fields.type[0].split('*'), datas = fields.data[0].split('*');
                    if ((names.length == sizes.length) && (types.length == datas.length) && (names.length == types.length)) {
                        for (var i = 0; i < names.length; i++) {
                            var originalName = names[i];
                            var safeName = webserver.path.basename(originalName);
                            if ((safeName !== originalName) || (webserver.common.IsFilenameValid(safeName) == false)) { res.sendStatus(404); return; }
                            var filedata = Buffer.from(datas[i].split(',')[1], 'base64');
                            if ((xfile.quota == null) || ((totalsize + filedata.length) < xfile.quota)) { // Check if quota would not be broken if we add this file
                                // Create the user folder if needed
                                (function (fullpath, filename, filedata) {
                                    webserver.fs.mkdir(xfile.fullpath, function () {
                                        // Write the file
                                        webserver.fs.writeFile(webserver.path.join(xfile.fullpath, filename), filedata, function () {
                                            webserver.parent.DispatchEvent([user._id], obj, 'updatefiles'); // Fire an event causing this user to update this files
                                        });
                                    });
                                })(xfile.fullpath, safeName, filedata);
                            } else {
                                // Send a notification
                                webserver.parent.DispatchEvent([user._id], obj, { action: 'notify', title: "Disk quota exceed", value: names[i], nolog: 1, id: Math.random() });
                            }
                        }
                    }
                } else {
                    // More typical upload method, the file data is in a multipart mime post.
                    for (var i in files.files) {
                        var file = files.files[i];
                        var originalFilename = (typeof file.originalFilename === 'string') ? file.originalFilename : '';
                        var safeOriginalFilename = webserver.path.basename(originalFilename);
                        var isFilenameAcceptable = (safeOriginalFilename === originalFilename) && webserver.common.IsFilenameValid(safeOriginalFilename);
                        const uploadTempPath = resolveSafeUploadTempPath(file.path);
                        if (uploadTempPath == null) { res.sendStatus(400); return; }
                        if (isFilenameAcceptable && ((xfile.quota == null) || ((totalsize + file.size) < xfile.quota))) { // Check if quota would not be broken if we add this file
                            var fpath = webserver.path.join(xfile.fullpath, safeOriginalFilename);

                            // See if we need to create the folder
                            var domainx = 'domain';
                            if (domain.id.length > 0) { domainx = 'domain-' + domain.id; }
                            try { webserver.fs.mkdirSync(webserver.parent.filespath); } catch (e) { }
                            try { webserver.fs.mkdirSync(webserver.parent.path.join(webserver.parent.filespath, domainx)); } catch (e) { }
                            try { webserver.fs.mkdirSync(xfile.fullpath); } catch (e) { }

                            // Rename the file
                            webserver.fs.rename(uploadTempPath, fpath, function (err) {
                                if (err && (err.code === 'EXDEV')) {
                                    // On some Linux, the rename will fail with a "EXDEV" error, do a copy+unlink instead.
                                    webserver.common.copyFile(uploadTempPath, fpath, function (err) {
                                        webserver.fs.unlink(uploadTempPath, function (err) {
                                            webserver.parent.DispatchEvent([user._id], obj, 'updatefiles'); // Fire an event causing this user to update this files
                                        });
                                    });
                                } else {
                                    webserver.parent.DispatchEvent([user._id], obj, 'updatefiles'); // Fire an event causing this user to update this files
                                }
                            });
                        } else {
                            // Send a notification
                            webserver.parent.DispatchEvent([user._id], obj, { action: 'notify', title: "Disk quota exceed", value: file.originalFilename, nolog: 1, id: Math.random() });
                            try { webserver.fs.unlink(uploadTempPath, function (err) { }); } catch (e) { }
                        }
                    }
                }
            } else {
                // Send a notification
                webserver.parent.DispatchEvent([user._id], obj, { action: 'notify', value: "Disk quota exceed", nolog: 1, id: Math.random() });
            }
            res.send('');
        });
    }

    // Upload a file to the server and then batch upload to many agents
    function handleUploadFileBatch(req, res) {
        const domain = checkUserIpAddress(req, res);
        if (domain == null) { return; }
        var authUserid = null;
        if ((req.session != null) && (typeof req.session.userid == 'string')) { authUserid = req.session.userid; }
        const multiparty = require('multiparty');
        const form = new multiparty.Form();
        form.parse(req, function (err, fields, files) {
            // If an authentication cookie is embedded in the form, use that.
            if ((fields != null) && (fields.auth != null) && (fields.auth.length == 1) && (typeof fields.auth[0] == 'string')) {
                var loginCookie = webserver.parent.decodeCookie(fields.auth[0], webserver.parent.loginCookieEncryptionKey, 60); // 60 minute timeout
                if ((loginCookie != null) && (checkAuthCookie(loginCookie, req) == false)) { loginCookie = null; } // Check cookie IP and session binding.
                if ((loginCookie != null) && isDeviceShareGuestCookie(loginCookie)) { loginCookie = null; } // Device share guest cookies are for relay sessions only.
                if ((loginCookie != null) && (domain.id == loginCookie.domainid)) { authUserid = loginCookie.userid; } // Use cookie authentication
            }
            if (authUserid == null) { res.sendStatus(401); return; }

            // Get the user
            const user = webserver.users[authUserid];
            if (user == null) { parent.debug('web', 'Batch upload error, invalid user.'); res.sendStatus(401); return; } // Check if user exists
            if (webserver.force2factorPending(domain, user, req)) { res.sendStatus(401); return; } // 2FA setup is still required for this account

            // Get fields
            if ((fields == null) || (fields.nodeIds == null) || (fields.nodeIds.length != 1)) { res.sendStatus(404); return; }
            var cmd = { nodeids: fields.nodeIds[0].split(','), files: [], user: user, domain: domain, overwrite: false, createFolder: false };
            if ((fields.winpath != null) && (fields.winpath.length == 1)) { cmd.windowsPath = fields.winpath[0]; }
            if ((fields.linuxpath != null) && (fields.linuxpath.length == 1)) { cmd.linuxPath = fields.linuxpath[0]; }
            if ((fields.overwriteFiles != null) && (fields.overwriteFiles.length == 1) && (fields.overwriteFiles[0] == 'on')) { cmd.overwrite = true; }
            if ((fields.createFolder != null) && (fields.createFolder.length == 1) && (fields.createFolder[0] == 'on')) { cmd.createFolder = true; }

            // Check if we have at least one target path
            if ((cmd.windowsPath == null) && (cmd.linuxPath == null)) {
                parent.debug('web', 'Batch upload error, invalid fields: ' + JSON.stringify(fields));
                res.send('');
                return;
            }

            // Get server temporary path
            var serverpath = webserver.path.join(webserver.filespath, 'tmp')
            try { webserver.fs.mkdirSync(webserver.parent.filespath); } catch (ex) { }
            try { webserver.fs.mkdirSync(serverpath); } catch (ex) { }

            // More typical upload method, the file data is in a multipart mime post.
            for (var i in files.files) {
                var file = files.files[i];
                // Keep only a plain filename for the temporary target, matching the single-file upload handler above.
                var originalFilename = (typeof file.originalFilename === 'string') ? file.originalFilename : '';
                var safeOriginalFilename = webserver.path.basename(originalFilename);
                if ((safeOriginalFilename !== originalFilename) || (webserver.common.IsFilenameValid(safeOriginalFilename) == false)) { res.sendStatus(404); return; }
                const ftarget = getRandomPassword() + '-' + safeOriginalFilename;
                const targetPath = webserver.path.join(serverpath, ftarget);
                const uploadTempPath = resolveSafeUploadTempPath(file.path);
                if (uploadTempPath == null) { res.sendStatus(400); return; }
                cmd.files.push({ name: safeOriginalFilename, target: ftarget });
                // Rename the file
                webserver.fs.rename(uploadTempPath, targetPath, function (err) {
                    if (err && (err.code === 'EXDEV')) {
                        // On some Linux, the rename will fail with a "EXDEV" error, do a copy+unlink instead.
                        webserver.common.copyFile(uploadTempPath, targetPath, function (err) { webserver.fs.unlink(uploadTempPath, function (err) { }); });
                    }
                });
            }

            // Instruct one of more agents to download a URL to a given local drive location.
            var tlsCertHash = null;
            if ((parent.args.ignoreagenthashcheck == null) || (parent.args.ignoreagenthashcheck === false)) { // TODO: If ignoreagenthashcheck is an array of IP addresses, not sure how to handle this.
                tlsCertHash = webserver.webCertificateFullHashs[cmd.domain.id];
                if (tlsCertHash != null) { tlsCertHash = Buffer.from(tlsCertHash, 'binary').toString('hex'); }
            }
            for (var i in cmd.nodeids) {
                webserver.GetNodeWithRights(cmd.domain, cmd.user, cmd.nodeids[i], function (node, rights, visible) {
                    if ((node == null) || ((rights & 8) == 0) || (visible == false)) return; // We don't have remote control rights to this device
                    if ((rights != MESHRIGHT_ADMIN) && ((rights & MESHRIGHT_NOFILES) != 0)) return; // This user is not allowed to use files on this device
                    var agentPath = (((node.agent.id > 0) && (node.agent.id < 5)) || (node.agent.id == 34)) ? cmd.windowsPath : cmd.linuxPath;
                    if (agentPath == null) return;

                    // Compute user consent
                    var consent = 0;
                    var mesh = webserver.meshes[node.meshid];
                    if (typeof domain.userconsentflags == 'number') { consent |= domain.userconsentflags; } // Add server required consent flags
                    if ((mesh != null) && (typeof mesh.consent == 'number')) { consent |= mesh.consent; } // Add device group user consent
                    if (typeof node.consent == 'number') { consent |= node.consent; } // Add node user consent
                    if (typeof user.consent == 'number') { consent |= user.consent; } // Add user consent

                    // Check if we need to add consent flags because of a user group link
                    if ((mesh != null) && (user.links != null) && (user.links[mesh._id] == null) && (user.links[node._id] == null)) {
                        // This user does not have a direct link to the device group or device. Find all user groups the would cause the link.
                        for (var i in user.links) {
                            var ugrp = webserver.userGroups[i];
                            if ((ugrp != null) && (ugrp.consent != null) && (ugrp.links != null) && ((ugrp.links[mesh._id] != null) || (ugrp.links[node._id] != null))) {
                                consent |= ugrp.consent; // Add user group consent flags
                            }
                        }
                    }

                    // Event that this operation is being performed.
                    var targets = webserver.CreateNodeDispatchTargets(node.meshid, node._id, ['server-users', cmd.user._id]);
                    var msgid = 103; // "Batch upload of {0} file(s) to folder {1}"
                    var event = { etype: 'node', userid: cmd.user._id, username: cmd.user.name, nodeid: node._id, action: 'batchupload', msg: 'Performing batch upload of ' + cmd.files.length + ' file(s) to ' + agentPath, msgid: msgid, msgArgs: [cmd.files.length, agentPath], domain: cmd.domain.id };
                    parent.DispatchEvent(targets, obj, event);

                    // Send the agent commands to perform the batch upload operation
                    for (var f in cmd.files) {
                        if (cmd.files[f].name != null) {
                            const acmd = { action: 'wget', userid: user._id, username: user.name, realname: user.realname, remoteaddr: req.clientIp, consent: consent, rights: rights, overwrite: cmd.overwrite, createFolder: cmd.createFolder, urlpath: '/agentdownload.ashx?c=' + webserver.parent.encodeCookie({ a: 'tmpdl', d: cmd.domain.id, nid: node._id, f: cmd.files[f].target }, webserver.parent.loginCookieEncryptionKey), path: webserver.path.join(agentPath, cmd.files[f].name), folder: agentPath, servertlshash: tlsCertHash };
                            var agent = webserver.wsagents[node._id];
                            if (agent != null) { try { agent.send(JSON.stringify(acmd)); } catch (ex) { } }
                            // TODO: Add support for peer servers.
                        }
                    }
                });
            }

            res.send('');
        });
    }
    webserver.handleMeshAgentRequest = handleMeshAgentRequest;
    webserver.handleMeshOsxAgentRequest = handleMeshOsxAgentRequest;
    webserver.handleMeshSettingsRequest = handleMeshSettingsRequest;
    webserver.handleMeshInstallScriptRequest = handleMeshInstallScriptRequest;
    webserver.handleDevicePowerEvents = handleDevicePowerEvents;

    obj.setupDomain = function (app, domain, url, h) {
        H = h;
        app.get(url + 'meshagents', handleMeshAgentRequest);
        app.get(url + 'meshosxagent', handleMeshOsxAgentRequest);
        app.get(url + 'meshsettings', handleMeshSettingsRequest);
        app.get(url + 'meshinstall.ps1', handleMeshInstallScriptRequest);
        app.get(url + 'devicepowerevents.ashx', handleDevicePowerEvents);
        app.get(url + 'downloadfile.ashx', handleDownloadFile);
        app.post(url + 'uploadfile.ashx', webserver.bodyParser.urlencoded({ extended: false }), handleUploadFile);
        app.post(url + 'uploadfilebatch.ashx', webserver.bodyParser.urlencoded({ extended: false }), handleUploadFileBatch);
    };

    return obj;
};
