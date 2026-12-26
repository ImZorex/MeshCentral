# AMT Wireless CIRA (Wi-Fi-only vPro) — research & implementation map

Status doc for persistent CIRA over Wi-Fi on laptops with **no LAN port and no MEBx
wireless toggle** (HP EliteBook 8 G1i class). Records how Intel achieves it (EMA/HBS
flow), exactly what this fork already implements, the gaps, and the two work lanes.
Companion operational notes: agent skill `meshcentral-fork/references/amt-enrollment.md`.

## 1. How Intel does it without MEBx (EMA / EMAgent flow)

The firmware toggle disappeared because everything moved to WS-Management, executable
from the OS side. EMA's chain:

1. **EMAgent** installs Intel **LMS** (Local Manageability Service) + ME drivers.
2. The EMA **AMT Profile → Wireless Settings → "Synchronize with host platform WiFi
   profiles"** option sets, over the management link:
   `AMT_WiFiPortConfigurationService.localProfileSynchronizationEnabled = 1` (PUT).
3. **LMS-side sync:** whenever Windows connects to a WLAN profile, LMS invokes
   `AMT_WiFiPortConfigurationService.AddWiFiSettings` and pushes SSID + credentials
   into the ME. The ME only accepts these host profiles when the flag in (2) is 1
   (Intel AMT Implementation & Reference Guide, "User Profiles and Admin Profiles").
4. The Wi-Fi **port** is enabled via `CIM_WiFiPort.RequestedState = 2` (the modern
   replacement of the old MEBx "Wireless Device Enable"; Intel's
   device-management-toolkit Console exposes exactly this pair of toggles plus
   `UEFIWiFiProfileShareEnabled`, gated by `AMT_BootCapabilities.UEFIWiFiCoExistenceAndProfileShare`).
5. With port enabled + a profile present, the ME roams autonomously in S0/Sx and
   **dials CIRA to the MPS server over Wi-Fi** — same `addMpsServer`/`addMpsPolicy`
   writes as wired (see LANonly/MPS section in the skill reference; port 4433,
   ME source port 16993).

Admin ("IT") profiles can skip host sync entirely: the manager calls
`AddWiFiSettings` directly with an embedded `CIM_WiFiEndpointSettings` instance.

## 2. What this fork already implements (verified 2026-12-25)

`amtmanager.js` — `attemptWifiSync(dev)`, chained into the normal per-device sync:

- Gate: runs only when `dev.connType == 2` — i.e. over the **agent-relayed LMS/wsman
  link** (`/apf.ashx`), which works even when ME wireless is down. That is exactly
  how the EliteBook is managed today (CCM via agent relay; wired CIRA not required).
- `BatchEnum` of `CIM_WiFiEndpointSettings`, `CIM_WiFiPort`,
  `AMT_WiFiPortConfigurationService`, `CIM_IEEE8021xSettings`, `AMT_PublicKeyCertificate`,
  `AMT_PublicPrivateKeyPair` (+ `AMT_8021XProfile` when domain 802.1x configured).
- **Enables local profile sync if off**: PUTs
  `localProfileSynchronizationEnabled = 1` ✓ (matches EMA step 2).
- **Server-defined IT profiles**: reconciles
  `domains.<x>.amtmanager.wifiprofiles` against ME profiles (add/remove, 802.1x
  matching for auth values `[5,7,32768,32769]`), calls
  `AMT_WiFiPortConfigurationService_AddWiFiSettings` with embedded instance fields
  `ElementName/InstanceID/SSID/AuthenticationMethod/EncryptionMethod/BSSType/Priority`;
  PSK passphrases carried in `PSKPassPhrase` for auth values `[4,6]`.
- Wired+wireless share the single 802.1x profile (upstream design note in code).

Supporting agent modules exist: `agents/modules_meshcore/wifi-scanner.js`(+
`-windows`) — currently **unused by the sync engine** (raw material for Lane B).

## 3. Gaps vs EMA parity

| Gap | Impact | Fix lane |
|---|---|---|
| ~~Never sets the Wi-Fi port state~~ **RETRACTION (2026-12-25): already implemented** — the sync chain calls `CIM_WiFiPort_RequestStateChange(32769)` ("Enabled in S0, Sx/AC"), hardcoded always-enable, right after the sync-flag Put | none — no code needed | **Lane A is config-only** (server `wifiprofiles` entry; the port + sync enables ride the existing checkin sync) |
| Host-profile sync relies on Intel **LMS** being installed; MeshCentral's agent replaces LMS for MEI but never relays Windows WLAN profiles | On boxes without LMS (our benches), sync flag=1 has nothing feeding it | **Lane B** (agent-side profile harvest → existing AddWiFiSettings engine) |
| `UEFIWiFiProfileShareEnabled` untouched | No pre-boot Wi-Fi | optional, boot-capability gated |

## 4. Lane A — bench procedure (wireless CIRA on the EliteBook)

1. **No code change needed** (see retraction above) — port enable + sync flag ride
   the existing checkin chain once the device has an AMT policy and connType 2 link.
2. Lab config: add the office SSID under `domains...amtmanager.wifiprofiles` —
   **array form** `[{name, ssid, authentication, encryption, type, password}]`
   (map form `{name:{...}}` is also accepted since #82; earlier builds silently
   DELETED it). Encryption valueMap: **4=CCMP**, 3=TKIP (not 5 — 5 means "None").
   Authentication: 6=WPA2-PSK, 4=WPA-PSK, 5=WPI, 7/32768/32769=802.1x variants
   (802.1x entries additionally require an `802.1x` object). `type` forced to 3
   (infrastructure). Per-group profiles now live in the device-group AMT policy
   (`mesh.amt.wifiprofiles` + `mesh.amt.wifisync`, editable in the SPA since #82;
   group entries override domain entries on name clash).
3. Let the EliteBook's agent-relay sync run (device checkin triggers the chain),
   then expect an ME dial from **any Wi-Fi source port → server :4433**;
   `ss -tn state established '( sport = :4433 )'` and node conn bitmask bit 2.
4. Verify Sx behavior (sleep/wake) — ME keeps the profile at priority ≥ host.

## 5. Lane B — spec outline (agent host-profile sync; review before building)

Goal: remove the LMS dependency. Agent (SYSTEM) enumerates connected Windows WLAN
profiles (`netsh wlan export profile key=clear` or wlansvc API via the existing
`wifi-scanner-windows` module), sends name/SSID/auth/encryption/PSK to the server on
request, server feeds the existing `attemptWifiSync` add/remove engine
(source='host' profiles flagged so config-defined IT profiles keep precedence).
Needs: wire frame (agent→server `wifiprofiles` message), privacy review (PSK material
in transit — encrypt channel already; retention = none server-side), policy gate
(opt-in per domain/group), macOS/Linux skipped initially.
**Process lock (Lawrence):** walk the plan, impact analysis, and rewrite scope BEFORE
starting implementation.

## 6. Related merged work

- **#81 (2026-12-26):** added the `UserSerialNumber` element to CommitChanges
  (seen missing in an early EliteBook AMT 20.0.11 fault XML). Later proven NOT
  the root cause — and an EMPTY element is itself a strict-schema fault on
  newer firmware (#90 makes the binding omit the element when absent;
  go-wsman-messages has no such INPUT at all — don't chase the serial angle
  again).
- **#91 (2026-12-26):** TRUE root cause of the CCM host-based-setup commit
  failure: after `IPS_HostBasedSetupService.Setup` moves the ME to admin-realm
  auth, the still-live wsman comm carries NULL credentials → `AccessDenied`
  ("sender not authorized") surfaced as HTTP 400, reproducible on AMT 15/16/20
  — not firmware-specific. Fix installs the new admin creds + clears digest
  challengeParams before the commit calls. EliteBook G1i verified activating
  clean to state 2 over Wi-Fi CIRA with this build.
- **#92 (open):** the wsman tunnel parser DISCARDED close-terminated response
  bodies (header-only processing) — every AMT 4xx fault arrived bodyless and
  undiagnosable. The whole serial-credential detour stemmed from this blind
  spot; fix buffers the body until socket/channel close.
- **#82 (2026-12-26):** Lane-B step 1 — per-group `wifiprofiles` + `wifisync` in
  the device-group AMT policy, merged (group > domain by name) into the
  `attemptWifiSync` reconcile; SPA group editor gained a "Wi-Fi & AMT wireless"
  block. Step 2 (agent relays Windows WLAN profiles, replacing LMS) NOT built
  yet — that is the remaining Lane B gap above.

- CIRA over **wired** is fully live on NUC11 (LANonly/`--cert` fix, 2026-12-25 —
  see skill reference "LANonly / MPS / silent-CIRA chain").
- `handleAmtCommand` wsman-construction crash fixed same day (was killing the
  server on any AMT-pane request once CIRA made the path reachable) — merged in #61.
