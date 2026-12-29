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
- [ ] (?) signtool / broken homeip.net display URL — string absent from fork JS; likely agent-embedded or config sample: recon needed
- [x] cert recommendation engine (bin/cert-advice.js) wired into --setup guidance, --doctor rows, and a startup one-liner for public-self-signed deployments

## P2 — Backend modernization
- [~] REST API v1 + scoped expiring bearer tokens + OpenAPI — BUILT on feat/rest-api-tokens @22fb2d77 (pushed, PR withheld per hold); openapi.json generation + 401/403 gates verified live; socket-mint E2E probe unfinished
- [ ] webserver.js route-group extraction (file still monolithic, 8.9K lines)
- [ ] structured logging / optional OTel traces (no logformat/OTEL refs)
- [~] cookie hardening: httpOnly ✓, sameSite configurable default 'lax' ✓; secure-by-default-on-https audit open

## P3 — Interface revamp
- [x] 3a shell + core pages; [x] 3b detail panes incl. KVM, terminal, files, registry, services, software
- [x] SOL (AMT serial console) #112; IDE-R/Redirection Storage #113; consent opt-in for media/SOL #114
- [x] file-explorer overhaul (columns/sort/multi-select/toolbar-zip/window parity) #115; toolbar redesign #116; order fix #117
- [x] 3c granular rights editor (site bits + per-group overrides) + Sessions page (live, kick) + agent invitation (code/link) — PR #123
- [x] 3d agent-policy editor (Policies page, CRUD verbs, sync policy cache) + group mapping (editmesh agentpolicyid, InstallFlags resolved into .msh downloads; AMT policy editor already shipped) — PR #124
- [x] 3e group membership editors + device-move — VERIFIED end-to-end (server suite 10/10: add/edit-rights/remove round-trips w/ DB asserts + changeDeviceMesh move/restore; UI: add/remove member + bulk device move live on bench). PR #125 adds the honest non-empty-group delete warning (group delete cascades device records today).
- [ ] 3f config domains/certs/plugins forms (SMTP section exists)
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

## P5 (PLANNED — inactive until Lawrence's explicit go)
- [ ] P5 full l10n coverage: every string (toolbars, column titles, field labels, descriptions, all pages) via modular, independently-uploadable language files; admin-uploadable languages; zero hardcoded catalogs frontend+backend. Keep new UI text on the i18n module path (tl/t) so P5 retrofit stays mechanical.
- [ ] T-g audit: ALL destructive actions (delete/remove/decommission: files, users, devices, groups, tokens, shares) use the shared in-app confirm modal — never browser-native confirm()
- [ ] T-h 2FA enrollment QR code (client-side render) on Your-account flow AND setup-enforced prompt; otpauth URL kept as manual fallback
- [ ] T-i state refresh after ALL SPA mutations (revoke/create/edit/delete/kick/... — shared mutation-complete -> refetch via web event bus); observed defect: API token Revoke does not refresh view
- [x] T-g audit: all destructive actions routed through shared ConfirmCard via promise-based askConfirm() + ConfirmHost in App (policy delete, file delete, domain remove, AMT ops/decommission) — zero window.confirm left in frontend/src
- [ ] T-j1 Agent Console reportedly broken - investigate, root-cause report first, then fix PR
- [ ] T-j2 Services popup title bypasses T-e convention ('<id> - Services' seen) - re-audit all tool titles incl. name-vs-id usage
- [ ] T-j3 MINIMIZE control on all nine expanded-device popups (Desktop, Terminal, Files, Registry, Software, Services, Agent Console, User Sessions, Intel AMT), consistent behavior
