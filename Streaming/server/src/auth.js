'use strict';
/**
 * Simple single-user auth.
 *
 * On login the plain password from the request is compared (timing-safe)
 * against the PASSWORD value in .env.  On success a random session token
 * is issued and kept in memory.  The token is valid until the server
 * restarts (or TOKEN_TTL_HOURS hours, default 24).
 *
 * Setup: just set PASSWORD=yourpassword in .env.  That's it.
 */
const crypto = require('crypto');
const config = require('./config');

const TOKEN_TTL_MS = (parseInt(process.env.TOKEN_TTL_HOURS, 10) || 24) * 60 * 60 * 1000;

let _token  = null;
let _expiry = 0;

/**
 * Validate password and (on success) generate a new session token.
 * Returns the token string, or null if the password is wrong.
 */
function login(password) {
  if (!config.password) {
    throw new Error('PASSWORD not set in .env');
  }

  // Constant-length buffers for timing-safe comparison
  const expected = Buffer.alloc(256);
  const provided = Buffer.alloc(256);
  expected.write(config.password);
  provided.write(password);

  if (!crypto.timingSafeEqual(expected, provided)) {
    return null;
  }

  _token  = crypto.randomBytes(32).toString('hex');
  _expiry = Date.now() + TOKEN_TTL_MS;
  return _token;
}

/**
 * Returns true if token matches the active session and has not expired.
 */
function validateToken(token) {
  if (!token || !_token) return false;
  if (Date.now() > _expiry) { _token = null; return false; }

  const a = Buffer.alloc(64);
  const b = Buffer.alloc(64);
  a.write(token);
  b.write(_token);
  return crypto.timingSafeEqual(a, b);
}

module.exports = { login, validateToken };
