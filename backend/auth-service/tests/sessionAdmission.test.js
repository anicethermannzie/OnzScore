const { EventEmitter } = require('events');
const { createAdmission } = require('../src/middleware/sessionAdmission');

function response() {
  const res = new EventEmitter();
  res.set = () => res;
  res.status = code => { res.statusCode = code; return res; };
  res.json = () => { res.headersSent = true; res.emit('finish'); return res; };
  return res;
}

test('trusted traffic has its own token bucket without forwarding-header identity', () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
  const gate = createAdmission({ concurrent: 2, rate: 2, burst: 2 });
  try {
    for (let i = 0; i < 2; i++) {
      const req = new EventEmitter(), res = response();
      gate.admit(req, res, () => { expect(req.sessionValidationAdmission.start()).toBe(true); req.sessionValidationAdmission.release(); });
    }
    const denied = response(); gate.admit(new EventEmitter(), denied, jest.fn());
    expect(denied.statusCode).toBe(429);
    clock.mockReturnValue(1500);
    const req = new EventEmitter(), res = response();
    const next = jest.fn(); gate.admit(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    req.sessionValidationAdmission.release();
  } finally { clock.mockRestore(); }
});

test('an incomplete authenticated request has a bounded body-read deadline', async () => {
  const gate = createAdmission({ concurrent: 1, rate: 20, burst: 40 });
  const req = new EventEmitter(); req.destroy = jest.fn();
  const res = response();
  gate.admit(req, res, () => {});
  expect(gate.stats().active).toBe(1);
  await new Promise(resolve => setTimeout(resolve, 275));
  expect(res.statusCode).toBe(408);
  expect(req.destroy).toHaveBeenCalledTimes(1);
  expect(gate.stats().active).toBe(0);
  expect(req.sessionValidationAdmission.start()).toBe(false);
});
