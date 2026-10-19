'use strict';
function limit(name, fallback, maximum) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > maximum) throw new Error(`Invalid ${name}`);
  return value;
}
module.exports = {
  concurrent: limit('SESSION_STATUS_MAX_CONCURRENT', 2, 32),
  rate: limit('SESSION_STATUS_RATE_PER_SECOND', 20, 1000),
  burst: limit('SESSION_STATUS_BURST', 40, 1000),
  bodyTimeout: limit('SESSION_STATUS_BODY_TIMEOUT_MS', 250, 1000),
  connectionTimeout: limit('SESSION_STATUS_CONNECTION_TIMEOUT_MS', 250, 2000),
  queryTimeout: limit('SESSION_STATUS_QUERY_TIMEOUT_MS', 750, 5000),
};
