-- A read-only PostgreSQL role for the model job: it can SELECT from the two ledger tables and nothing else.
--
-- Run it YOURSELF, once per environment, as the database owner (or a superuser), connected to the application
-- database (the one that holds prediction_ledger; its name is POSTGRES_DB), with a password you generate:
--
--   psql "<connection string as the owner>" -v ro_password="$(openssl rand -hex 24)" -f ledger_readonly_role.sql
--
-- Keep that password out of the repository and out of this file: it goes into the model job's environment
-- file as LEDGER_DATABASE_URL=postgresql://onz_model_ro:<password>@postgres:5432/<database>
--
-- What it does NOT do, on purpose: it never REVOKEs anything from PUBLIC and never touches an existing role,
-- so the application keeps working exactly as before. It only adds one new role with two SELECT grants.
-- The role cannot see user_picks, user_coupons, users, sessions or any other table: without a GRANT,
-- PostgreSQL answers "permission denied".
--
-- The guarantee is the privileges, not the session settings: a role may switch default_transaction_read_only
-- off for itself, but with no INSERT/UPDATE/DELETE/CREATE privilege that changes nothing. (On PostgreSQL 15+,
-- which this project runs (16), PUBLIC cannot create objects in the public schema, so CREATE TABLE is refused.)
--
-- To remove it later:  DROP OWNED BY onz_model_ro; DROP ROLE onz_model_ro;

\set ON_ERROR_STOP on

CREATE ROLE onz_model_ro LOGIN PASSWORD :'ro_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT CONNECTION LIMIT 2;

-- Guard rails (the privileges below are the real lock).
ALTER ROLE onz_model_ro SET default_transaction_read_only = on;
ALTER ROLE onz_model_ro SET statement_timeout = '30s';
ALTER ROLE onz_model_ro SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE onz_model_ro SET lock_timeout = '5s';

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO onz_model_ro', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO onz_model_ro;

-- The ledger, and only the ledger. prediction_ledger holds the published predictions and their grading;
-- ticket_ledger the daily coupons and their grading. Neither contains personal data.
GRANT SELECT ON TABLE prediction_ledger, ticket_ledger TO onz_model_ro;

-- Check (read the result: every line must say "denied" except the two SELECTs):
--   SELECT has_table_privilege('onz_model_ro', 'prediction_ledger', 'SELECT')  AS ledger_select,   -- true
--          has_table_privilege('onz_model_ro', 'prediction_ledger', 'INSERT')  AS ledger_insert,   -- false
--          has_table_privilege('onz_model_ro', 'user_picks',        'SELECT')  AS picks_select,    -- false
--          has_table_privilege('onz_model_ro', 'users',             'SELECT')  AS users_select;    -- false
