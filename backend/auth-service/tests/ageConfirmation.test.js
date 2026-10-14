/**
 * Registration is 18+ only: the validator must refuse any body whose
 * ageConfirmed is not exactly true.
 */
const { validateRegister } = require('../src/validators/authValidator');

function run(body) {
  const req = { body };
  const res = { statusCode: 200, payload: null, status(code) { this.statusCode = code; return this; }, json(p) { this.payload = p; return this; } };
  let passed = false;
  validateRegister(req, res, () => { passed = true; });
  return { passed, res };
}

const valid = { username: 'anicet', email: 'a@example.com', password: 'Passw0rdOK' };

describe('register age confirmation', () => {
  test('accepts ageConfirmed: true', () => {
    expect(run({ ...valid, ageConfirmed: true }).passed).toBe(true);
  });

  test.each([
    ['missing', undefined],
    ['false', false],
    ['a string', 'yes'],
  ])('refuses %s', (_label, value) => {
    const body = { ...valid };
    if (value !== undefined) body.ageConfirmed = value;
    const { passed, res } = run(body);
    expect(passed).toBe(false);
    expect(res.statusCode).toBe(400);
    expect(res.payload.details).toContain('You must be 18 or older to use MatchWise.');
  });
});
