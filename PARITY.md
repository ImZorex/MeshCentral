# Legacy → SPA Feature Parity

Status of the classic MeshCentral UI (`views/default.handlebars`) as ported to the
modern Preact portal (`frontend/src`). Verified by static wire recon + lab E2E.
Legend: ✅ ported & verified · 🟡 ported, limited verification · ⛔ not ported (niche / deferred)

## Devices

| Legacy feature | Verb(s) | SPA status |
|---|---|---|
| List, sort, search, group filter | meshinfo | ✅ |
| AMT state badge (pre-prov/activated) | node.intelamt.state/flags | ✅ |
| Console-based live facts (CPU/mem, ps, kill) | msg ps/pskill/cpuinfo | ✅ (Processes panel) |
| Agent remote desktop | tunnel p=2 (agent-redir-ws) | ✅ viewer-module reuse |
| Desktop toolbar: Ctrl-Alt-Del | opcode 10 | ✅ (button wired; firing skipped on user's live laptop by choice) |
| Desktop toolbar: input-lock toggle | opcode 87 + state query | ✅ (lock/unlock round-trip on EliteBook, live echo) |
| Terminal (SSH/serial/console p=1) | tunnel p=1 | ✅ |
| Files (p=5/10) | tunnel p=5 | ✅ |
| Registry editor (p=4) | listroots/list/setvalue(kind) | ✅ live E2E |
| Software inventory + uninstall | software/installedapps, uninstallapp | ✅ 109 apps E2E |
| Services (list/start/stop/restart) | msg services/service* | ✅ 614 units E2E |
| Agent console (full verb catalog) | msg console + agentdisconnect | ✅ help E2E |
| Device messages: toast / message box / alert | toast, msg messagebox | ✅ delivery-ack E2E |
| Notes | getNotes/setNotes | ✅ DB round-trip |
| Tags / description / name edit | changedevice | ✅ DB-verified |
| Last seen | lastconnect(s) | ✅ |
| Power: sleep/reset/off, AMT wake/BIOS, WoL | poweraction (2/3/4, 302/311), wakedevices | ✅ codes per meshcore ExecPowerState |
| Power history (24h strip) | powertimeline | ✅ 96-slot render |
| Move device between groups | changeDeviceMesh | ✅ + nodemeshchange reconcile |
| Delete device / uninstall agent | removedevices / uninstallagent | ✅ with confirms |
| Guest sharing links | createDeviceShareLink/deviceShares/removeDeviceShare | ✅ |
| AMT general settings over CIRA wsman | amt mode=2 Get-GeneralSettings | 🟡 error-path verified; CIRA-positive needs MPS-bound host |
| Notifications (agent notify ops) | agentreboot etc. | 🟡 |

## Groups

| Legacy feature | Verb | Status |
|---|---|---|
| Create / rename / delete | createmesh/editmesh/deletemesh | ✅ |
| Members: add/remove/rights | addmeshuser/removemeshuser | ✅ |
| Notify all members | userbroadcast (target=mesh) | ✅ E2E |
| Intel AMT policy (CCM/ACM/auto, CIRA setup, password) | meshamtpolicy | ✅ DB-verified; drives meshagent.js sendUpdatedIntelAmtPolicy |
| Consent / recording / expiry flags | editmesh (consent+flags+expireDevs) | ✅ DB round-trip; folded into group editor box — Policies page retired |

## Users / Server / Events

| Legacy feature | Verb | Status |
|---|---|---|
| User CRUD + roles + site-admin matrix | adduser/edituser/removeuser | ✅ (#21/#22 + guards #27/#29) |
| Last-admin lockout guard | server-side | ✅ (#29, live matrix) |
| Server config viewer + editor + merge-patch | serverconfig | ✅ disk-verified E2E |
| Structured settings (name, SMTP, LE, scan ranges) | serverconfig merge | ✅ |
| Branding name fallback to Host header | serverinfo.name | ✅ (fixes 'un-configured' on dev certs) |
| Events list, paging, filters, manual entries | events/setDeviceEvent | ✅ (#26; manual 🟡) |
| Downloads page | static | ✅ |
| Device chat (assistant handshake) | meshmessenger nodeid + /messenger popup | ✅ live E2E (page 200, frame ok) |
| User-to-user chat | meshmessenger userid + /messenger | ✅ live E2E (mgr1) |
| User consent policy (group) | editmesh consent bits (1/2/8/16/32/64) | ✅ live E2E (DB 73) |
| User consent policy (device) | changedevice consent | ✅ live E2E (DB 48) |
| Windows user-session listing | msg/userSessions (data = keyed object) | ✅ live on EliteBook |
| KVM display/session switch | KVM ops 11 GetDisplays / 12 SetDisplay | 🟡 toolbar select ported; needs multi-display agent to exercise |
| userSessions reply shape | data is KEYED OBJECT {'1':{...}} not array | ✅ live frame proof (EliteBook, Intel-Demo Active) |
| UI restructure (this batch) | FloatingWindow chrome, multi-instance windows | ✅ device actions moved to pane; terminal+files+desktop+console concurrent windows E2E |
| Group Actions (bulk: power/move/tags/notify/delete/uninstall/CSV) | nodeids[] arrays on proven verbs | ✅ live (toast frame w/ 1-dev selection; bar + select-all E2E) |
| Step-up password confirm (destructive user ops) | NEW server verb verifypassword (read-only checkUserPassword) | ✅ live both directions (wrong pw keeps session) |
| Device View Columns picker | legacy deviceViewSettings + `lastconnects` verb | ✅ 19 cols, localStorage persist, live cells E2E (LAN/LastSeen/Users verified) |
| Confirm-password fields | client-side match gate | ✅ create-user + change-password, mismatch blocks (E2E) |
| TOTP self-enrollment (profile page) | otpauth-request/setup/clear | 🟡 ported + honest timeout toast; server gates on dotted cert CN (lab cert is 'un-configured') |
| CIRA setup.bin wizard | amtsetupbin (file = base64 reply) | ✅ live (1402-byte reply, download wired) |
| Wired AMT scan | scanamtdevice → results in wrapped {action:'event'} | ✅ live (RMCP range scan + toast) |
| Intel DSM import | importamtdevices {meshid, amtdevices} | 🟡 (wire verified in code; needs a DSM export to exercise) |

## Not ported (deliberate backlog)

⛔ IDER / one-click recovery (server-side ISO mounts), MQTT publishing, agent-core
upload/updateAgents, wallpaper control, direct AMT host-mode (mode 1) pages,
powertimeline full chart page.
Wire specs for all of these exist in the recon table (see repo history of
this doc's parent effort); each is additive and UI-only except scan/import.
