/**
 * @file
 * @description Password hashing (scrypt, memory-hard) with optional server-side pepper.
 * Hash format is self-describing: $scrypt$N$r$p$salt_b64$hash_b64
 * Legacy formats (pbkdf2 / iishash digests) are intentionally NOT accepted for stored
 * MeshCentral passwords: environments upgrading from older installs must reset account
 * passwords (see meshcentral --resetaccount).
 */
'use strict';

const crypto = require('crypto');

// scrypt parameters: N=2^17, r=8, p=1 (OWASP minimum, ~128 MiB memory cost, ~100-250ms)
const SCRYPT_N = 131072, SCRYPT_R = 8, SCRYPT_P = 1, SCRYPT_LEN = 32, SCRYPT_MAXMEM = 256 * 1024 * 1024;
const SALT_BYTES = 16;
let pepper = null;

// Set the hash pepper: a secret that lives in the server CONFIG file, never in the database.
// With a pepper set, a stolen database dump alone cannot be brute-forced offline without
// also reading the config file.
exports.setPepper = function (value) {
    pepper = null;
    if (typeof value == 'string' && value.length > 0) { const b = Buffer.from(value, 'base64'); if (b.length > 0) pepper = b; }
};
exports.hasPepper = function () { return pepper != null; };

function kdfInput(pwd) {
    const raw = Buffer.from(String(pwd), 'utf8');
    // This value is never the final stored digest — it is the HMAC-precursor to the salted scrypt KDF
    // (memory-hard, N=2^17) below. The password is properly stretched.
    if (pepper != null) { const h = crypto.createHmac('sha256', pepper); h.update(raw); return h.digest(); } // codeql[js/password-needs-hash] HMAC precursor to salted scrypt KDF below, not a storage hash
    return raw;
}

// exports.hash(pwd, fn(err, hash))  — generates a fresh random salt internally
exports.hash = function (pwd, fn) {
    crypto.randomBytes(SALT_BYTES, function (err, salt) {
        if (err) return fn(err);
        crypto.scrypt(kdfInput(pwd), salt, SCRYPT_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM }, function (err2, dk) {
            if (err2) return fn(err2);
            fn(null, '$scrypt$' + SCRYPT_N + '$' + SCRYPT_R + '$' + SCRYPT_P + '$' + salt.toString('base64') + '$' + dk.toString('base64'));
        });
    });
};

// exports.verify(pwd, storedHash, fn(err, ok)) — constant-time comparison
exports.verify = function (pwd, stored, fn) {
    if (typeof stored != 'string' || stored.indexOf('$scrypt$') != 0) return fn(new Error('Unsupported password hash format, reset the password for this account.'));
    const parts = stored.split('$');    // ['', 'scrypt', N, r, p, salt, hash]
    if (parts.length != 7) return fn(new Error('Malformed password hash.'));
    let salt, want;
    try { salt = Buffer.from(parts[5], 'base64'); want = Buffer.from(parts[6], 'base64'); } catch (ex) { return fn(ex); }
    crypto.scrypt(kdfInput(pwd), salt, want.length, { N: parseInt(parts[2]), r: parseInt(parts[3]), p: parseInt(parts[4]), maxmem: SCRYPT_MAXMEM }, function (err, dk) {
        if (err) return fn(err);
        fn(null, want.length == dk.length && crypto.timingSafeEqual(want, dk));
    });
};

// kept for SSO/SSPI integration accounts (passtype) only — not used for stored MeshCentral passwords
exports.iishash = function (type, pwd, salt, fn) {
    if (type == 0) {
        fn(null, pwd);
    } else if (type == 1) {
        const hash = crypto.createHash('sha1');
        hash.update(Buffer.concat([Buffer.from(salt, 'base64'), Buffer.from(pwd, 'utf16le')]));
        fn(null, hash.digest().toString('base64'));
    } else {
        fn('invalid type');
    }
};
