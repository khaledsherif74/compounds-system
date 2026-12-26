const test = require('node:test');
const assert = require('node:assert/strict');
const { applyViewMode, isReadPermission } = require('../src/utils/viewMode');
const { createAuthMiddleware } = require('../src/middlewares/auth.factory');
const {
  permissionsFor,
  PERMISSIONS: P,
} = require('../src/constants/permissions');

const elhelbCtx = site => ({
  isSystemAdmin: true,
  site,
  role: 'ELHELB_ENGINEER',
  permissions: permissionsFor('ELHELB_ENGINEER'),
});
const VIEW = { 'x-view-only': '1' };

test('View mode: an Elhelb member inside a compound keeps only read permissions', () => {
  const ctx = applyViewMode({ headers: VIEW }, elhelbCtx({ id: 'A' }));
  assert.equal(ctx.readOnly, true);
  assert.ok(ctx.permissions.length > 0);
  assert.ok(ctx.permissions.every(isReadPermission));
  assert.ok(!ctx.permissions.includes(P.GATES_MANAGE));
  assert.ok(ctx.permissions.includes(P.GATES_VIEW));
});

test('View mode is ignored without the header, on the admin address, and for compound users', () => {
  const full = elhelbCtx({ id: 'A' });
  assert.equal(applyViewMode({ headers: {} }, full), full);
  const admin = elhelbCtx(null);
  assert.equal(applyViewMode({ headers: VIEW }, admin), admin);
  const manager = {
    isSystemAdmin: false,
    site: { id: 'A' },
    permissions: permissionsFor('MANAGER'),
  };
  assert.equal(applyViewMode({ headers: VIEW }, manager), manager);
});

test('auth middleware: header applies View mode; last active is saved at most once a minute', async () => {
  const touched = [];
  const user = {
    id: 'el',
    isActive: true,
    adminLevel: 'ENGINEER',
    allSites: true,
    lastActiveAt: null,
  };
  const mw = createAuthMiddleware({
    verifyToken: t => ({ sub: t, jti: 'j' }),
    isRevoked: async () => false,
    findUser: async () => user,
    findMembership: async () => null,
    hasAdminAccess: async () => false,
    findOnlySite: async () => null,
    touchUser: async u => touched.push(u.id),
  })();
  const req = {
    headers: VIEW,
    cookies: { token: 'el' },
    tenant: { kind: 'site', site: { id: 'A', status: 'ACTIVE' } },
  };
  let err = 'not called';
  await mw(req, {}, e => {
    err = e ?? null;
  });
  assert.equal(err, null);
  assert.equal(req.ctx.readOnly, true);
  assert.ok(!req.ctx.permissions.includes(P.GATES_MANAGE));
  assert.deepEqual(touched, ['el']);

  user.lastActiveAt = new Date();
  await mw({ ...req, headers: {} }, {}, () => {});
  assert.deepEqual(touched, ['el']);
});
