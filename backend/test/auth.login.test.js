const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, withOwnerUnits } = require('../test-support/world');

const { prisma } = setup();
const authService = require('../src/services/auth.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  withOwnerUnits(prisma);
};
const siteA = () => prisma.db.site.find(s => s.id === 'siteA');
const siteB = () => prisma.db.site.find(s => s.id === 'siteB');
const req = tenant => ({
  tenant,
  headers: {},
  method: 'POST',
  originalUrl: '/api/v1/auth/login',
  ip: '1.1.1.1',
});
const onSite = site => req({ kind: 'site', site });
const onAdmin = () => req({ kind: 'admin', site: null });
const login = (identifier, request, password = 'pass1234') =>
  authService.login({ identifier, password }, request);
const unauthorized = e => e.statusCode === 401;

test('owner logs in on his own compound: token, user, site and permissions', async () => {
  reset();
  const { user, token } = await login('ownerA', onSite(siteA()));
  assert.equal(token, 'token-for-ownerA');
  assert.equal(user.role, 'OWNER');
  assert.equal(user.site.id, 'siteA');
  assert.equal(user.unitCode, 'A-1');
  assert.equal(user.password, undefined);
  assert.ok(user.permissions.includes('vehicles:create'));
  assert.equal(user.permissions.includes('gates:manage'), false);
});

test('login works with username, phone or email', async () => {
  reset();
  const u = prisma.db.user.find(x => x.id === 'ownerA');
  for (const id of [u.username, u.phone, u.email]) {
    assert.equal((await login(id, onSite(siteA()))).user.id, 'ownerA');
  }
});

test('manager sees the role name MANAGER (old names are gone from the API)', async () => {
  reset();
  assert.equal((await login('mgrA', onSite(siteA()))).user.role, 'MANAGER');
});

test('right password but NOT a member of this compound = same 401 as a wrong password', async () => {
  reset();
  await assert.rejects(login('ownerA', onSite(siteB())), unauthorized);
  await assert.rejects(
    login('ownerA', onSite(siteA()), 'wrong-password'),
    unauthorized,
  );
});

test("a person in two compounds can log in to both, with that compound's data", async () => {
  reset();
  const a = await login('ownerBoth', onSite(siteA()));
  const b = await login('ownerBoth', onSite(siteB()));
  assert.equal(a.user.site.id, 'siteA');
  assert.equal(b.user.site.id, 'siteB');
  assert.equal(a.user.unitCode, 'A-9');
  assert.equal(b.user.unitCode, 'B-9');
});

test('disabled membership cannot log in there (but can in the other compound)', async () => {
  reset();
  prisma.db.membership.find(m => m.id === 'm-both-A').isActive = false;
  await assert.rejects(login('ownerBoth', onSite(siteA())), unauthorized);
  assert.equal(
    (await login('ownerBoth', onSite(siteB()))).user.site.id,
    'siteB',
  );
});

test('disabled account, unknown account = 401', async () => {
  reset();
  prisma.db.user.find(u => u.id === 'ownerA').isActive = false;
  await assert.rejects(login('ownerA', onSite(siteA())), unauthorized);
  await assert.rejects(login('nobody', onSite(siteA())), unauthorized);
});

test('compound manager cannot log in on the admin address', async () => {
  reset();
  await assert.rejects(login('mgrA', onAdmin()), unauthorized);
});

test('Elhelb owner logs in on the admin address: no site, role ELHELB_OWNER', async () => {
  reset();
  const { user } = await login('elhelbOwner', onAdmin());
  assert.equal(user.site, null);
  assert.equal(user.role, 'ELHELB_OWNER');
  assert.equal(user.isSystemAdmin, true);
  assert.ok(user.permissions.includes('sites:manage'));
});

test('Elhelb owner can log in on any compound address', async () => {
  reset();
  assert.equal(
    (await login('elhelbOwner', onSite(siteB()))).user.site.id,
    'siteB',
  );
});

test('Elhelb support with chosen sites: only those compounds', async () => {
  reset();
  assert.equal(
    (await login('elhelbSupport', onSite(siteA()))).user.role,
    'ELHELB_SUPPORT',
  );
  await assert.rejects(login('elhelbSupport', onSite(siteB())), unauthorized);
});

test('old address (no site) with exactly one compound still works', async () => {
  reset();
  prisma.db.site.splice(1, 1);
  const { user } = await login('ownerA', req({ kind: 'none', site: null }));
  assert.equal(user.site.id, 'siteA');
});

test('old address with several compounds: compound user is refused, Elhelb owner is let in', async () => {
  reset();
  await assert.rejects(
    login('ownerA', req({ kind: 'none', site: null })),
    unauthorized,
  );
  assert.equal(
    (await login('elhelbOwner', req({ kind: 'none', site: null }))).user.site,
    null,
  );
});

test('audit: LOGIN gets the compound, failed login gets it from the address', async () => {
  reset();
  await login('ownerA', onSite(siteA()));
  await assert.rejects(login('ownerA', onSite(siteA()), 'wrong'), unauthorized);
  const logs = prisma.db.auditLog;
  assert.equal(logs.find(l => l.action === 'LOGIN').siteId, 'siteA');
  assert.equal(logs.find(l => l.action === 'LOGIN_FAILED').siteId, 'siteA');
  assert.equal(logs.find(l => l.action === 'LOGIN_FAILED').role, 'OWNER');
});

test('audit: failed login of a person from ANOTHER compound does not name him here', async () => {
  reset();
  await assert.rejects(login('ownerA', onSite(siteB())), unauthorized);
  await assert.rejects(login('ownerA', onSite(siteB()), 'wrong'), unauthorized);
  const fails = prisma.db.auditLog.filter(l => l.action === 'LOGIN_FAILED');
  assert.equal(fails.length, 2);
  for (const l of fails) {
    assert.equal(l.siteId, 'siteB');
    assert.equal(l.userId, null);
    assert.equal(l.details.identifier, 'ownerA');
    assert.equal(l.details.reason, undefined);
  }
});

test("/auth/me: profile with this compound's car count", async () => {
  reset();
  const { ctxFor } = require('../test-support/world');
  const profile = await authService.getProfile(
    ctxFor(prisma, 'ownerBoth', 'siteA'),
  );
  assert.equal(profile.vehicleCount, 1);
  assert.equal(profile.site.id, 'siteA');
  assert.equal(profile.password, undefined);
});

test('login of an Elhelb member inside a compound in View mode returns read permissions only', async () => {
  reset();
  const request = onSite(siteA());
  request.headers = { 'x-view-only': '1' };
  const { user } = await login('elhelbOwner', request);
  assert.ok(user.permissions.length > 0);
  assert.ok(user.permissions.every(p => /:(view|view-own)$/.test(p)));
});

test('view mode switch is audited with the compound (Elhelb inside a compound only)', async () => {
  reset();
  const { ctxFor, reqFor } = require('../test-support/world');
  const ctx = ctxFor(prisma, 'elhelbOwner', 'siteA');
  await authService.setViewMode(ctx, 'edit', reqFor(ctx));
  const row = prisma.db.auditLog.find(a => a.action === 'ADMIN_VIEW_MODE');
  assert.equal(row.siteId, 'siteA');
  assert.equal(row.details.mode, 'edit');
  await assert.rejects(
    authService.setViewMode(ctxFor(prisma, 'mgrA', 'siteA'), 'edit', reqFor(ctx)),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    authService.setViewMode(ctxFor(prisma, 'elhelbOwner', null), 'view', reqFor(ctx)),
    e => e.statusCode === 400,
  );
});
