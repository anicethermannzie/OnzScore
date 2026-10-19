'use strict';

const fs = require('fs');

/**
 * Redis credentials.
 *
 * REDIS_PASSWORD_FILE (a Docker/Kubernetes secret file) is preferred: the value
 * then never sits in the container's environment or `docker inspect`. If it is
 * set it wins; REDIS_PASSWORD is the fallback for running outside Compose.
 *
 * ONE normalization rule, identical in the Redis startup script
 * (docker-compose.yml) and in every client (this module, the match-service copy,
 * and prediction-service's redis_client.py): remove exactly one trailing line
 * feed; the result must be non-empty and must not end with CR or LF. So an empty,
 * newline-only, multi-newline or CRLF-terminated secret is an error everywhere,
 * never silently reinterpreted. The file is read as raw bytes (no newline
 * translation) and must be valid UTF-8.
 *
 * The password is passed to ioredis as a plain string, never inside a URL, so
 * any characters are safe. Errors never include the password or the file's
 * content. In production a missing password is a startup error.
 */
// Preserve a leading BOM as password data, matching Redis and Python.
const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function normalizePassword(raw, source) {
  const password = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
  if (!password) throw new Error(`${source} is empty`);
  if (/[\r\n]$/.test(password)) {
    throw new Error(`${source} must not end with a line break (remove extra newlines or a CRLF)`);
  }
  return password;
}

function resolveRedisPassword(env = process.env, readFile = fs.readFileSync) {
  const file = env.REDIS_PASSWORD_FILE;
  let password;

  if (file) {
    let raw;
    try {
      const data = readFile(file);
      raw = typeof data === 'string' ? data : DECODER.decode(data);
    } catch (err) {
      // Matched by name/code, not instanceof: the error may come from another realm.
      if (err && (err.name === 'TypeError' || err.code === 'ERR_ENCODING_INVALID_ENCODED_DATA')) {
        throw new Error('REDIS_PASSWORD_FILE is not valid UTF-8');
      }
      throw new Error(`REDIS_PASSWORD_FILE is set but cannot be read (${err.code || 'error'})`);
    }
    password = normalizePassword(raw, 'REDIS_PASSWORD_FILE');
  } else if (env.REDIS_PASSWORD) {
    password = normalizePassword(env.REDIS_PASSWORD, 'REDIS_PASSWORD');
  }

  if (!password && /^(production|prod)$/i.test(env.NODE_ENV || '')) {
    throw new Error('A Redis password is required in production (REDIS_PASSWORD_FILE or REDIS_PASSWORD)');
  }
  return password;
}

// Replies Redis sends for a missing, wrong or insufficient credential.
const AUTH_ERROR = /^(NOAUTH|WRONGPASS|NOPERM|ERR invalid password|ERR AUTH|ERR Client sent AUTH)/i;

function isRedisAuthError(err) {
  return Boolean(err) && AUTH_ERROR.test(String(err.message || ''));
}

module.exports = { resolveRedisPassword, isRedisAuthError };
