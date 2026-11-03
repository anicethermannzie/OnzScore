const fs = require('fs');
const path = require('path');

// Regression: authRoutes begins with router.use(sessionCookie.protect) (a CSRF
// guard for the cookie session flow). Express runs it for every request under
// /api/auth, so Bearer-token routers mounted AFTER authRoutes answered every POST
// with 403 "Invalid request origin" (breaking Stripe checkout). They must be
// mounted before it.
describe('app route mount order', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  const at = (needle) => {
    const i = src.indexOf(needle);
    expect(i).toBeGreaterThan(-1);
    return i;
  };

  test('billing router is mounted before authRoutes', () => {
    expect(at("app.use('/api/auth/billing', billingRoutes);"))
      .toBeLessThan(at("app.use('/api/auth', authRoutes);"));
  });

  test('wellbeing router is mounted before authRoutes', () => {
    expect(at("app.use('/api/auth/wellbeing'"))
      .toBeLessThan(at("app.use('/api/auth', authRoutes);"));
  });
});
