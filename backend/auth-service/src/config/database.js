const { Pool } = require('pg');
const logger = require('../utils/logger');
const validation = require('./sessionValidation');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT, 10) || 5432,
  database: process.env.DB_NAME || 'betaction',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10,                  // max pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error', { error: err.message });
});

// Reserve the existing pool for login, refresh, logout and password reset.
// Server statement_timeout terminates work even if an upstream client aborts.
const sessionPool = new Pool({ ...pool.options,
  // pg-pool makes this property non-enumerable; object spread omits it.
  password: pool.options.password,
  max: validation.concurrent,
  connectionTimeoutMillis: validation.connectionTimeout,
  statement_timeout: validation.queryTimeout,
  query_timeout: validation.queryTimeout + 250,
  application_name: 'matchwise-session-validation',
});
sessionPool.on('error', () => logger.error('Session validation database connection unavailable'));

module.exports = { pool, sessionPool };
