# MeshCentral Fork — Structure Review & Build Plan

Repo: https://github.com/ImZorex/MeshCentral (forked from Ylianst/MeshCentral @ master, Dec 2026 snapshot)
Local: ~/hermes-workspace/meshcentral-fork
License: Apache-2.0 — fork/modernize is fully permitted.

## 1. Application Structure (as-is)

### Backend — Node.js, CommonJS, ~63.5K LOC in 50 root files
| Module | LOC | Role |
|---|---|---|
| webserver.js | 11,491 | Express app: routes, sessions, WebSocket handlers, REST + UI backend monolith |
| meshuser.js | 9,059 | Users, accounts, site/device permissions, consent, 2FA, login state |
| meshcentral.js | 4,690 | Main orchestrator / startup / module wiring |
| db.js | 4,589 | Storage abstraction: SQLite (embedded default), MongoDB, PostgreSQL, MariaDB/MySQL (NeDB/AceBase/MongoJS removed) |
| meshagent.js | 2,335 | Agent state, commands, tasks, power mgmt |
| amtmanager.js + amt/ | 6,062 | Intel AMT: CIRA, WSMAN, iDR, redirection (overlaps EM-Console work) |
| apprelays.js / meshrelay.js / webrelayserver.js | ~4,500 | TCP/SSH/RDP/VNC/Web relays |
| mpsserver.js | 1,497 | MPS (MQTT-over-TLS) server for agents + CIRA |
| authenticode.js, letsencrypt.js, certoperations.js | ~5,000 | Agent code-signing, ACME, cert handling |
| multiserver.js | 703 | Clustering / agent routing across servers |
| meshdesktopmultiplex.js | 1,465 | Multiplexes many desktop streams |
| pluginHandler.js | 918 | Plugin system |
| meshctrl.js | 3,357 | CLI admin tool |

### Frontend — no framework, ~100K LOC of monoliths
- views/*.handlebars: 3 giant server-rendered pages that embed ALL HTML+JS:
  - default3.handlebars (25,217 L) — the experimental "modern" UI
  - default.handlebars (22,035 L) — classic UI
  - default-mobile.handlebars (8,456 L)
- public/scripts: jQuery + Bootstrap 3-era + moment.js (vendored, 18K L), plus
  per-feature socket relay clients (amt-*.js, agent-desktop-*.js, xterm, noVNC 1.x)

### Agent — effectively out of scope
- agents/*.js (14K L) = meshcore.js JS layer embedded in compiled MeshAgent binaries
  (binary source lives in the separate MeshAgent3 repo). Agent binaries are downloaded
  releases; we do NOT rewrite the agent.

### Other
- rdp/ (~1M) — JS RDP stack (ASN.1/core/security/protocol) for browser-based RDP
- translate/ — i18n pipeline; docker/ — existing images; install.sh — legacy installer

## 2. Language / Port-vs-Rewrite Decision

**Verdict: Keep Node.js for the core. Do NOT rewrite backend in Go/Rust.**

Reasoning:
- The backend encodes ~9 years of protocol edge cases (CIRA, MPS, websockets, AMT WSMAN,
  desktop framing, relay corner cases). A Go/Rust rewrite is 60K+ LOC of high-risk
  protocol re-implementation with zero user-visible payoff for v1.
- Node is a fine fit: I/O-bound, websocket-heavy server. Upstream already runs on modern V8.
- The actual problems are (a) an unmaintainable jQuery/Handlebars frontend and (b) rough
  deployment/ops UX — both fixable without touching wire protocols.

Decisions:
1. **Backend**: keep Node.js LTS, migrate to **TypeScript incrementally** (checkJS →
   per-module .ts, new code in TS only). Keep CommonJS interop initially.
2. **Frontend**: **rewrite as an SPA** — Vite + TypeScript + **Preact** (or React) +
   Tailwind + shadcn-style components. Rationale: smallest runtime, easy incremental
   embedding, huge ecosystem for xterm.js / noVNC 1.4+ / Monaco integrations.
   Keep old Handlebars UI behind a toggle until parity.
3. **Agent**: port nothing; consume official MeshAgent binaries (same as upstream).
4. **AMT layer**: reuse, and cross-pollinate learnings/fixes from the EM-Console
   (MeshCommander fork) work — WSMan parser, ACL, audit already proven against AMT 20.0.5.
5. **Real port candidates** (mechanical, low-risk): moment.js → date-fns; vendored
   jQuery plugins → native/typed libs; Bootstrap 3 → Tailwind; noVNC fork → upstream noVNC 1.5.

## 3. Build Plan (phased)

### Phase 0 — Foundation (repo hygiene)
- CI: GitHub Actions (lint, node --test e2e smoke, Docker build), dependabot, branch protection
- Convert config schema + add `--check-config`; tsconfig with allowJs+checkJS
- Dev container / docker-compose.dev (server + mongo + postgres) — one-command up

### Phase 1 — Deployment UX (headline feature)
- First-run wizard: `npx meshcentral-lite` or single binary (pkg/bun) → auto HTTPS via
  Let's Encrypt (already internal), interactive config, ports, admin account creation
- Official hardened Docker image (multi-stage, non-root, healthcheck, pinned digest) +
  docker-compose with MongoDB, plus a Helm chart
- Self-diagnostic command: `meshcentral --doctor` (checks certs, agent connectivity,
  DB, ports, DNS, clock)

### Phase 2 — Backend modernization (no protocol changes)
- Type-check the 15 largest modules; extract webserver.js route groups into modules
- First-class REST API v2 + API tokens (scoped, expiring) + OpenAPI spec
- Structured logging + optional OpenTelemetry traces; audit log UI
- Session/cookie hardening defaults (Secure, SameSite, idle timeout policy)

### Phase 3 — New frontend (the big one)
- SPA skeleton: auth, device list, group tree — talking to existing WS/REST endpoints
- Feature screens in priority order: dashboard+search → device detail → remote desktop
  launcher (embed xterm/noVNC/RDP components) → files → AMT console → users/permissions →
  events/audit → plugin settings
- Dark mode, keyboard palette (Cmd-K), responsive/mobile, i18n via formatjs
- Parity gate: every old-UI feature verified, then flip default3/old UI behind config flag

### Phase 4 — User-friendliness features
- Onboarding: sample device group + guided "add your first device" with copy-paste install cmds
- Notifications: web-push/email/Slack/Telegram/Teams hooks for events (new device, power state, consent requests)
- Device tags + saved views + better search/filters
- Consent UX overhaul (one-link approve, expiry, audit trail)
- Bulk operations, scheduled maintenance windows
- Assistant/CLI polish: friendly `meshctrl` errors, `--json` everywhere

### Phase 5 — Stretch
- WebRTC assist sessions (p2p for low latency; signaling already half-present)
- Plugin store + sandboxed plugin runtime
- Upstream PRs where it makes sense (Ylianst is active and receptive)

## 4. Risks
- **Parity trap**: 9-year-old UI has thousands of small behaviors. Mitigate with the
  toggle + feature-matrix checklist before removing old UI.
- **Upstream drift**: fork must rebase regularly; prefer upstreamable PRs to reduce divergence.
- **Agent binary trust**: keep authenticode/verification path intact; never weaken signing.
- **Scope creep on backend rewrite**: hard rule — no wire-protocol changes in Phases 0–3.

## 4b. Decisions (locked 2026-12-20, updated 2026-12-21, shipped 2026-12-22)
- Frontend framework: **Preact** (+ Vite + TypeScript + Tailwind) — confirmed by Lawrence
- Fork name: stays **MeshCentral** for now (branding decision deferred)
- Baseline tag `upstream-baseline` pushed; `upstream` remote configured for regular rebases
- Storage security: clean break — scrypt+peppered hashes, no legacy hash formats; envelope-encrypted
  sensitive DB fields by default (see docs/security-storage.md, PR #8)
- Databases: **SQLite becomes the embedded default; NeDB is removed from the codebase entirely**
  (Lawrence 2026-12-21: "we are modernizing, leave legacy stuff out"). MongoDB/PostgreSQL/MariaDB
  stay first-class. No NeDB migration tooling ships in the product.
- Login rate limiting: server-configurable (`Settings.MaxInvalidLogin`), persisted to the DB,
  surfaced on the login page without hard-coded values (PR #9/#11)
- Pepper construction: HMAC-SHA256 over the **scrypt-derived key** (post-KDF), never over the raw
  password — CodeQL-clean, same threat model (PR #8 chain final commits)
- ALL merged 2026-12-22: #8 security → #11 rate-limit → #12 SQLite/legacy-removal → #13 one-shot pepper fix.
  Lab re-initialized on SQLite (agents re-paired). Docker note: modern-syslog injected as optionalDependency
  (node-gyp@8 vs Node 24 was a latent master-wide flake; now degrades gracefully).

## 5. Immediate next actions
1. Tag baseline `upstream-baseline` in fork; set up CI (Phase 0)
2. Prove the stack end-to-end locally: SQLite + Docker compose run
3. Spike: SPA skeleton connecting to a running server's WS to list devices (de-risks Phase 3 early)
