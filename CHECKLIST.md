# P0-P4 Progress Checklist (verified against code, 2026-12-29)

Legend: [x] shipped+verified · [~] partial · [ ] open · (?) needs recon
Merged-PR evidence in parens. Verified by code grep, not memory.

## P0 — Foundation
- [x] CI: 7-check matrix (typecheck, tests, CodeQL, Docker smoke, helm lint) — every merged PR
- [x] NeDB removed; SQLite/Postgres/Mongo/AST backends only
- [x] `--doctor` self-diagnostic (meshcentral.js:234, bin/doctor.js)
- [x] config schema validator + `--checkconfig` one-shot (config-schema.js, wired into --doctor and CI smoke)
- [x] tsc `checkJs` allowlist gate (tsconfig.checkjs.json + CI step; 7 runtime/tooling modules clean. Deferred to growth rounds: authenticode+pkcs7-modified (67), certoperations (32), mpsserver (14), firebase (needs firebase-admin types)

## P1 — Deployment UX
- [x] First-run `--setup` interactive wizard (bin/setup-wizard.js, meshcentral.js:251)
- [x] Helm chart (charts/meshcentral: Chart.yaml + values.yaml) — helm-lint in CI
- [x] Hardened image: non-root USER node + HEALTHCHECK (docker/Dockerfile:238-240)
- [x] `npx meshcentral-lite` zero-config quickstart (bin/meshcentral-lite: localhost 8080/8081 eval profile, first-account-becomes-admin, CI smoke)
- [x] signtool / broken homeip.net display URL — considered done: Lawrence confirms it was older code, no action (was: absent from fork JS; likely agent-embedded or config sample: recon needed
- [x] cert recommendation engine (bin/cert-advice.js) wired into --setup guidance, --doctor rows, and a startup one-liner for public-self-signed deployments

## P2 — Backend modernization
- [~] REST API v1 + scoped expiring bearer tokens + OpenAPI — BUILT on feat/rest-api-tokens @22fb2d77 (pushed, PR withheld per hold); openapi.json generation + 401/403 gates verified live; socket-mint E2E probe unfinished
- [x] webserver.js route-group extraction — COMPLETE 2026-12-30: 4 slices (#138 misc-static→routes-misc.js, #147 account-forms→routes-account.js, #149 agent-provisioning→routes-agent.js, #153 login→routes-login.js); webserver.js 9.0K→~6.1K lines (−32%), all handlers verbatim, byte-identical parity per slice, 9/9 CI each. Device-ops left in place by coordinator ruling (no fracturing for line count).
- [x] structured logging / optional OTel traces — JSON-lines sink (Settings.LogFormat:'json') + AsyncLocalStorage request-correlation ids + supervisor-echo passthrough (root cause of early double-wrap: meshcentral.js pipes child stdout through console.log); optional @opentelemetry/api trace fields, no bundled dep; default text mode never loads the module; 8 node:test unit tests wired into CI smoke job; PR #167
- [x] gate auto-commit upgrade (P2 straggler): auto-rebundle.yml post-merge workflow commits+pushes the deterministic rebundle when master's public/m diverges (zero-churn on clean merges, single-flight concurrency + head re-check, loop-free via GITHUB_TOKEN push semantics, build-fail never touches master); ci.yml bundle-freshness scoped to non-push events
- [x] cookie hardening: httpOnly ✓, sameSite configurable default 'lax' ✓; secure-by-default policy PR (cookiepolicy.js: Secure follows browser-side TLS per request, Settings.CookieSecure true/false/auto escape hatch, twofactor sameSite unified) — audit matrix in PR body

## P3 — Interface revamp
- [x] 3a shell + core pages; [x] 3b detail panes incl. KVM, terminal, files, registry, services, software
- [x] SOL (AMT serial console) #112; IDE-R/Redirection Storage #113; consent opt-in for media/SOL #114
- [x] file-explorer overhaul (columns/sort/multi-select/toolbar-zip/window parity) #115; toolbar redesign #116; order fix #117
- [x] 3c granular rights editor (site bits + per-group overrides) + Sessions page (live, kick) + agent invitation (code/link) — PR #123
- [x] 3d agent-policy editor (Policies page, CRUD verbs, sync policy cache) + group mapping (editmesh agentpolicyid, InstallFlags resolved into .msh downloads; AMT policy editor already shipped) — PR #124
- [x] 3e group membership editors + device-move — VERIFIED end-to-end (server suite 10/10: add/edit-rights/remove round-trips w/ DB asserts + changeDeviceMesh move/restore; UI: add/remove member + bulk device move live on bench). PR #125 adds the honest non-empty-group delete warning (group delete cascades device records today).
~~3f config domains/certs/plugins forms~~ — stale row removed: shipped with #127's merge chain (SMTP section exists ✓)
- [x] 3g shares/messenger/one-time-links pages — Shares page (allDeviceShares roll-up verb, create/revoke guest links, login-token center w/ one-time tokenPass, chat launcher) PR #128; device-pane sharing + invite deep links were pre-existing
- [x] 3h LEGACY RIP-OUT GATE — delete views/default*.handlebars + legacy JS (blocked on 3c-3g parity)
- [x] i18n pipeline · Cmd-K palette · density toggle — runtime i18n module (EN/中文 chrome, English fallback, localStorage) + Ctrl+K palette (pages/device-search/actions); density toggle was pre-existing, verified live. Full page-body string migration = P4.

## P4 — User-friendliness
- [x] onboarding guided flow (nav page: group -> invite link -> live first-connection wait, persisted progress; auto-popup gate left as P4 polish) PR #131
- [ ] notification hooks: web-push / email / Slack / Telegram / Teams
- [ ] device tags + saved views + advanced search filters
- [ ] consent UX overhaul: one-link approve, expiry config, audit trail
- [ ] bulk operations + maintenance windows
- [ ] meshctrl polish (`--json` on every command)

## Phase 5 (stretch, unchanged from PLAN.md)

- [x] T-a KVM top-bar Connect/Disconnect toggle, center duplicate button removed (PR #136)
- [x] T-b Mount Storage + Quality icons -> Lucide (HardDrive, SlidersHorizontal) inline w/ labels

- [x] T-c file explorer: title File Explorer; Parent/Home/Refresh as Lucide icon+label (Cut/Copy design)

- [x] T-d file-browser columns resizable (SortHeader width handle, table-fixed, ellipsis)

- [x] T-e popup window titles: Title Case + "<device> - <Window Title>" via FloatingWindow (single point)
- [x] T-h 2FA enrollment QR (client-side qrcode.min.js in Profile setup block, URL fallback kept) + force2factor probe auto-opens enrollment
- [x] T-i named repro fixed: API-tokens revoke refresh (page-scoped listener rule: unmount-unsubscribe + 15s refetch; server revoke now echoes updated list); same-class fix Devices lastconnect row; 33 timeout-kill sites audited — 31 verified request-scoped (responseid/one-shot), Users/Groups/Policies/Shares mutation paths use props.refresh()/interval pattern
- [x] T-j2 window-title uniformity: FloatingWindow prop renamed name->devName (forces every call site through the audit); Agent Console/Services/Intel AMT swapped from <tool> - <id8> to <device> - <Tool>; regression guard: title composed at one point, per-pane string building now impossible without touching the interface
- [x] T-j3 minimize: one control in FloatingWindow (all nine popups) — collapse to title bar, body hidden via CSS but stays mounted (streams survive), restore re-expands at remembered size/pos
- [x] T-j3b minimize-to-chip: window animates (250ms) to a bottom-right floating chip (title + restore square, double-click also restores); multiple minimized windows stack along the bottom-right, newest at left; body stays mounted -> streams survive; registry + re-render bump keeps slots consistent
- [x] Task 2 KVM idle-drop root-caused + fixed: agent-side 3-min data-idle teardown (channel-close observed, no close frame to browser -> 1005). SPA desktop.ts now sends the module's own ctrl-channel RTT every 10s (keeps both directions non-silent on static screens). Who-kills-it citation: no server-side 180s timer exists in this repo (grep 180000/3*60000: only amtscanner DNS cache); AGENT-CHANNEL-CLOSE frame logged by instrumented bench at drop time -> killer is agent-side idle logic (MeshAgent lane may confirm the constant in agent source).
- [x] T-k black-on-disconnect (AMT remote desktop): canvas painted black on ws close / ME state-0 / Disconnect button / pane close; plus 1s keepalive-miss detector (RX quiet >8s while live = silent death -> blackout + stop + status), so a frame-less teardown no longer shows a misleading frozen image
- [x] T-m AMT Remote Desktop settings editor: 'Remote Desktop' row in the AMT window is a link -> floating config window (default display / session timeout / opt-in + timeout / port 5900 / screen blanking), reads via wsmanBatch, writes via NEW additive wsmanPutKvm command (whitelisted IPS_KVMRedirectionSettingData scalars, same CIRA stack; redirection/keepalive logic untouched per Lawrence Task-2 ruling). Field drops = device 'session timeout 3 minutes' setting, not a code bug — Task 2 closed as config; #154 keepalive kept as agent-path hardening (revert on request).
- [x] T-n link+config windows for 4 more status rows (Name/Features/Power/Time); Configure button removed, text-click everywhere; additive whitelisted wsmanSet + wsmanMethod commands; redirection logic untouched
- [x] T-o Redirection Storage sidebar entry removed; Mount Storage toolbar button now toggles an anchored expander (context-menu style, right-most, click-away/second-click closes) holding the FULL storage UI (Connect/Disconnect-Mount-Refresh, CD-ROM/floppy/session-start, upload, boot help). IDER session survives pane switches; closes on window unmount.
- [x] legacy useZRLE dead-wiring fixed -> useRLE (7 sites, 5 view files): classic Image-Encoding dropdown RLE/RAW half now actually negotiates encodings; fork fix, upstream filing Lawrence's separate call.
- [x] Task 2 KVM idle-drop - CLOSED (no code change owed). Lawrence verbatim: 1. Yes, it is managed. 2. Drops is due to the AMT Remote Desktop timeout setting. Configurable on the device itself. No issue at all. 3. Yes it does. Root cause = device-side ME SessionTimeout; #154 kept as agent-path hardening; stale bench pane read (amtManaged:false) logged as corrected.
- [x] T-q CLOSED (field-confirmed by Lawrence @0ca71a09, EliteBook: '1 min idle time works, AMT RDP did timeout in 1 min') — fix chain #175 write-leg TLS retry + #178 self-heal + #180; original row: all five editor dialogs save-fail -> partial-PUT suspect fixed via GET-patch-PUT commander parity; ME status+stage now surfaced verbatim in dialogs; one field retry classifies.
- [x] T-r Getting Started rework: card PERSISTENT (dismiss state + localStorage key removed), single Add-your-first-device link, guided steps live in floating welcome window via existing /onboarding route.
- [x] AMT KVM encoding Phase 1+2 COMPLETE (study lane closes): Phase 1 (#156) ships the base-4 Image Encoding ladder wired via commander's canonical encflags bitmask (module property is useRLE — classic UI's useZRLE assignment was dead, fixed separately); Phase 2 (#166) adds the six v16+ cap-gated modes (ZRLE4G/ZRLE8G/RLE4G/RLE8G/ZRLE8/ZRLE16) + Decimate control, gated by IPS_KVMRedirectionSettingData (ZlibControlSupported / GrayscalePixelFormatSupported / InitialDecimationModeForLowRes) already read by the status pane — inband ext cmd2/cmd4 emission requires kvmExtChanged wired (classic portal never set it; #166 sets it only on ext-capable firmware so v15 handshakes stay byte-identical). Live wire proof on EliteBook v20 (800x600 ServerInit, SetEncodings/SetPixelFormat/KvmExtCmd frames captured per mode; menu=10 options, decimation shown) and NUC11 v15 (menu=base-4, persisted extended flags clamp to supported bits, decimation hidden, zero ext frames). Persistence _spaAmtKvmEnc/_spaAmtKvmDec; live change bounces via stopStream funnel (T-k blackout legs intact). Study: fork-notes amt-kvm-encoding-study-20261230.md + amt-encoding-phase2-table-20261231.md.
- [x] T-q culprit: 502@parse was OUR local extract label, not an ME fault — batch-parity extraction + unwrap + self-reporting keys; consent theory doubly dead.
- [x] T-u 404 page: SPA-native NotFound (drifting-node SVG constellation, theme-token colors, zero assets/deps), wired as router fallback for unknown hash routes; dashboard + history.back actions; route echo in mono chip.
- [x] HOTFIX encoding-caps-on-KVM: kvm mount fires a caps-only wsman batch (STATUS_ENUMS) when statusRaw null; encTick state bump rehydrates caps-gated choices reactively; toolbar never blocks. Root cause per a385a6d0: caps read a ref only populated by the status pane visit.
- [x] Quality -> toolbar button + anchored right-most expander (same primitive as Mount Storage): encoding list + Decimate + firmware-note; buttons mutually exclusive; current pick echoed in the button label.
- [x] no-CIRA fastfail ALREADY shipped in preamble (#86-era): writes answer instantly with clear error when tunnel down; 408 therefore means tunnel-UP-but-ME-pending. Slice narrowed to client copy: pass through the server error string in dialog echoes (was showing undefined status).
- [x] T-q ROOT CAUGHT (legacy-axis directive): wsmanBatch carries the #88 stale-TLS 408->16992 clear-retry; the new write GET/PUT legs did not -> EliteBook (tls=1, stale TLS side) reads fine but EVERY write 408s at get. Both cases now run stack->retry-on-clear exactly like batch.
- [x] ME-reboot SELF-HEAL: per-ciraconn poison counter (wsmanheal.js, threshold 2 consecutive timeout/401) -> drop-and-redial the ONE CIRA conn + fail-rest-fast 503; the bounce-no-more cure (root cause: stale-boot digest/channel state — other lane's controlled experiment)
- [x] Staleness guard: 30s + visibilitychange poll of /m/index.html bundle name vs running bundle; dismissible chip, manual reload only, never auto-reloads during live sessions
- [x] T-p: __GIT_SHA__ build-time literal removed (vite define + App.tsx); About row reads serverinfo.gitsha (server lazy git rev-parse, cached); rebuilds byte-stable
- [x] T-t SPA hardening: webider socket reclaims stale refs (no more silent snapback wedge), explicit 'refused before hello' note on zero-frame 1006, 30s ping keepalive (AmtConsole.tsx)
- [x] T-x Onboarding: Getting Started card opens animated centered wizard popup (no route hop; FloatingWindow center prop); progress rail + staggered step entrance; #/onboarding hash still works (App/Dashboard/Onboarding/FloatingWindow)
- [x] T-xb Onboarding splash goes MODAL: FloatingWindow 'modal' mode (centered, no title bar, no drag, dim overlay, body-corner X); centered paper-plane header w/ one-shot take-off + trail; pad-card inset; rail/steps/#182 anims intact
- [x] T-v Messenger: /messenger page (list+thread, requests banner, in/out status) + admin pop-out FloatingWindows per conversation; store.ts = verified wire (meshrelay.ashx?id=meshmessenger/<enc>/<enc>, p200 pairing; chat-requests via main socket). All strings tl('msg.*'). No server changes.
- [x] T-y Login card: animated inline brand lockup (SVG lane intro, 2x band ~60px mark, SMIL freeze one-shot w/ mount-replay key, bg-rect stripped, Inter wordmark, geometry verified == BrandMark.tsx)
- [x] P4 notification hooks S1: server event -> HTTP webhook fan-out (Settings.Webhooks, generic/slack/teams, eventlog chokepoint in DispatchEvent, default-off per hook, bounded retry+4xx-disable, AllowInsecureLocal lab hatch). Upstream lineage: Ylianst/MeshCentral #2671 (event webhooks), #4293/#4651 (Discord), #5972 (Slack connect/disconnect), #4786 (ticketing webhooks). Slices 2-4 (HMAC+meshctrl test, server-level TG/Discord/push, SPA UI) per design pass.
- [x] SPA promoted to root: logged-out GET / serves the SPA shell (animated lockup login); /legacy pins classic UI (logged-out login + authenticated app); authenticated root was already SPA (P3h). Redirect-free; auth surface shared (/login et al unchanged). Prior arc origin/feat/swap-spa-root-legacy inspected — approach superseded (predates determinism + #187; carried its /legacy pin idea). Only hardcoded classic root ref: error404 'home' link -> now lands on SPA home by design.
- [x] T-xc Splash round-2: modal 24vw(-60%)/54.6vh(-30%) clamp-protected; header 2x (44px warn-accent title + 68px plane, overflow-clipped bottom-left fly-in); rail shows pulsing numbered circle for current step; login card: lockup viewBox cropped to content band (padding gone, mark stays ~61px), +gap password->Sign-in for future remember-me row
- [x] P4 notification hooks S2: HMAC-SHA256 X-MeshCentral-Signature per-hook Secret (never in payloads/logs), persisted guarded audit events (sent batched by default, AuditSent opt-in per hook), meshctrl webhooks [--test <hook>] status+fires; also removes an env-guarded debug line left in master by S1.
- [x] P4 S4-server-side: webhook admin CRUD (meshctrl webhooks --add/--set/--delete + 'webhookadmin' WS command) with hot-reload (no restart), config.json backup, schema gate before write, secrets masked on every read path (config-schema.maskWebhookSecrets; sentinel __SECRETCARRY__ round-trips safely through serverconfig get/set). Removes the NHSTATS boot probe that rode into master with #188 (same hardlink-through class as the NHDBG one; disclosure).
- [x] P4 notification hooks S3: server-level channel fan-out on the hub (type email via meshmail SMTP, type msg via opted-in user msghandles — ntfy URL-addressable handles ride the hub's own timeout-guarded transport because MeshCentral's patched global agents can stall module-direct requests, type push via performWebPush for subscribed admins). All default-off; audit batched. Live E2E: signed webhook + ntfy handle round trip + SMTP sink receipt, one login event, three channels.
- [x] T-w Legacy residue sweep (SPA surface @root since #189): inventory table in PR — all 11 static /scripts includes traced to live call-sites (KEEP-with-reason), qrcode dynamic loader keep, zero dead imports / jQuery-isms / handlebars idioms / classic-id leaks in frontend/src; public/scripts files shared with /legacy remain exempt-by-design
- [x] Rights S-A: server-side authz gaps closed — amtsetupbin (domain setup.bin was readable by ANY user; now FULLADMIN), getpolicylist (ANY user read all policy docs; now SERVERUPDATE parity), activesessions/kicksession (gate read decimal `& 10` = FILEACCESS|MANAGEUSERS instead of 0x10 SERVERUPDATE — fixed), silent denies now acked (edituser line-1, webhooks gate). E2E: viewer/mgr/upd/admin matrix on isolated ports.

- [x] Rights S-B: server-side plugin actions floored (site right / registered ACL / .userCalls opt-in; node-routed plugin calls unchanged), right 4096 'nonewdevices' now enforced at addlocaldevice/addamtdevice/importamtdevices (was dead), and webhookadmin no longer persists the __SECRETCARRY__ sentinel on edit (fixes the #194 unsigned-after-restart divergence; disk retains real bytes, runtime-only carry as fallback). Audit correction: right 128 'notools' was NOT dead — webserver closes sockets for bit-holders at both auth paths (7432/7585); no command-level floors added, upstream semantics preserved.


## Notes — cross-cutting findings

- **E2E lanes: one live socket per user session** — two simultaneous control sockets on ONE admin session silently kick each other (writes land on the killed socket; symptoms look like ignored commands). Close before reopening; sequential > concurrent for admin-driven setup. (MeshAgent 02 finding, banked 2027-01-02.)
- **Audit grep lesson**: rights checks exist as `user.siteadmin & CONSTANT` and `& 0x1000` hex forms — pattern `siteadmin & 128` misses `siteadmin & SITERIGHT_NOMESHCMD`; enumerate constants first, then all three spellings (decimal, hex, named).

- **In-server outbound requests can stall silently**: MeshCentral patches global http/https agents for proxy support; a module-direct `https.request` inside the server process may never open a socket and produce no error (process-level uncaughtException guard swallows traces). Any new outbound call must use explicit `agent:false` + timeout + 'error' listener (pattern: notifications.js queueHttp). Plausibly explains upstream 'notification never arrived' reports. (2027-01-02, P4 S3 E2E.)
- **Sandbox hardlinks are bidirectional**: editing a sandbox copy via plain `open(p,'w')` writes THROUGH into its source worktree — two debug probes rode into master this way (#188: NHDBG line, NHSTATS line; both since removed). Detach with `cp --remove-destination` before instrumenting; grep the source tree for probe markers before every commit. (2027-01-02/03.)
- [x] T-xc.1 splash width +20% (App.tsx:233 clamp 320/24vw/460 -> 384/28.8vw/552) per Lawrence direct — button text wrap fix; bundle rebuilt in-PR
- [x] P4-S4 hooks admin UI: Settings > Notification webhooks card — list/add/edit/delete on Settings.Webhooks via webhookadmin (hot-applied), type selector (generic|slack|teams|email|msg|push), events/recipients CSV, Enabled toggle (add defaults OFF), write-only Secret with __SECRETCARRY__ sentinel round-trip; all strings tl()-keyed (P5)
- [ ] T-α Device Groups rename: nav/palette i18n key nav.groups -> "Device Groups"/设备组 (was "Groups"/分组 overriding correct fallback), icon UsersRound->Boxes (nav App.tsx:36 + Onboarding step-1), Dashboard stat label, Users page membership column header; bundle rebuilt in-PR
