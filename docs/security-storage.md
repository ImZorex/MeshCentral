# Credential & Secret Storage

MeshCentral stores two kinds of secret material, and this fork hardens both by default on fresh installs.

## 1. Account passwords — scrypt + salt + pepper

Passwords are never stored in plaintext. They are hashed with **scrypt** (memory-hard KDF, N=2^17, r=8, p=1 — OWASP-recommended parameters) using a **fresh random salt per account**, with an optional **pepper** folded into the *derived key*:

```
stored hash = $scrypt$N$r$p$<salt>$HMAC-SHA256( pepper, scrypt( password, salt ) )
```

* The pepper (`Settings.HashPepper`) is applied **after** the KDF — never to the raw password — keeping the same guarantee (a stolen DB dump cannot be brute-forced offline without the config file) while presenting no weak-construction pattern to static analysis. Rotating or removing the pepper invalidates stored hashes; fix imported accounts with `meshcentral --resetaccount <userid> --pass ...`.

* The pepper is `Settings.HashPepper` in `config.json`. It lives **only in the config file, never in the database** — so a stolen DB dump (backup, replica, leak) cannot be brute-forced offline without also reading the server's config.
* Verification is constant-time and self-describing: the stored string carries the KDF parameters, so costs can be raised in future releases without breaking existing accounts.
* **No legacy formats are accepted** on this branch: environments migrating from older builds must reset account passwords (`meshcentral --resetaccount <user> --pass <newpass>` with the server stopped).
* Both `--setup` (wizard) and the Docker entrypoint generate a strong pepper automatically on first run. If `HashPepper` is missing the server prints a warning at startup and `--doctor` flags it.

## 2. Database records — AES-256-GCM field encryption

With `Settings.DBRecordsEncryptKey` set (generated automatically by `--setup` and by the container entrypoint), the storage layer transparently encrypts the sensitive fields of every record:

| Record | Fields encrypted at rest |
|---|---|
| Accounts | `hash`, TOTP secret (`otpsecret`), OTP keys, email/SMS 2FA bindings, password history |
| Devices | stored SSH / RDP credentials, Intel AMT passwords |
| Meshes | AMT wireless passwords |

The encryption key is a random 32-byte value held in `config.json` — the database files themselves (the embedded SQLite database, MongoDB, PostgreSQL, MariaDB) contain only opaque `_CRYPT` blobs for those fields. Backup dumps of the DB are therefore safe to store off-box; keep config.json out of them (or encrypt backups).

## 3. Login tokens

API/login-token secrets (`meshctrl CreateLoginToken`) are stored scrypt-hashed with the same pepper — a leaked token table yields no usable tokens.

## Checking your deployment

```
node meshcentral.js --doctor
```
reports the active hash format, whether the pepper is configured, and whether record encryption is on, and flags any accounts still holding an unsupported legacy hash for reset.

## 4. Login rate limiting (configurable, never hard-coded)

The login page enforces whatever policy is in `Settings.MaxInvalidLogin` — the client fetches it
live from `GET /loginpolicy` and renders remaining-attempts and a server-derived lockout countdown:

| Key | Meaning | Default |
|---|---|---|
| `Count` | failed attempts that trigger lockout | 10 |
| `Time` | window (minutes) the attempts are counted in | 10 |
| `CooloffTime` | lockout duration (minutes) | server default |
| `blocking` | `iprange` \| `ip` \| `username` | `iprange` |
| `MaxInvalidLogin: false` | disable throttling entirely | — |

Configure via any surface: `--setup` wizard (two questions), container env
(`LOGIN_MAX_FAILS`, `LOGIN_FAIL_WINDOW_MINUTES`, `LOGIN_LOCKOUT_MINUTES`, `LOGIN_BLOCKING_MODE`),
Helm `loginRateLimit:` block, or config.json directly. `--doctor` reports the active policy.
Enforcement is always server-side; the page UI only reflects it.

Attempts are tracked **per key**, where the key is the client IP range (`iprange`, the default), the
exact IP (`ip`), or the account name (`username` — classic account lockout, immune to IP rotation).
The table is **persisted to the database** (`server-ratelimit` document, write-through, coalesced
~2s) so lockouts survive server restarts and crashes — a restart is no longer an attacker's reset
button. The invalid-2FA throttle (`Settings.MaxInvalid2FA`) is persisted the same way.
`GET /loginpolicy` reports the caller's own state; in username mode append `?user=<name>` to query
a specific account.
