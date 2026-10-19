const constructors = [];
jest.mock('pg', () => ({ Pool: jest.fn(function(options) { constructors.push(options); this.options = options; this.on = jest.fn(); }) }));
const { pool, sessionPool } = require('../src/config/database');
test('introspection uses a separate pool with server and client query deadlines', () => {
  expect(sessionPool).not.toBe(pool);
  expect(constructors[0].max).toBe(10);
  expect(constructors[1]).toMatchObject({ max: 2, connectionTimeoutMillis: 250, statement_timeout: 750, query_timeout: 1000 });
});
