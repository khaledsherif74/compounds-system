const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveAccess, createAccessResolver } = require('../src/utils/access');

const siteA = { id: 'A', status: 'ACTIVE' };
const member = { role: 'OWNER', isActive: true, unitCode: 'A-1' };
const owner = { id: 'u1', adminLevel: null, allSites: false };
const elhelb = lvl => ({ id: 'e1', adminLevel: lvl, allSites: false });

test('member of the site gets in with the membership role', () => {
  const r = resolveAccess({ user: owner, tenant: { kind: 'site', site: siteA }, site: siteA, membership: member });
  assert.equal(r.ok, true);
  assert.equal(r.ctx.role, 'OWNER');
  assert.equal(r.ctx.site, siteA);
  assert.ok(r.ctx.permissions.includes('vehicles:create'));
});

test('no membership = 403, disabled membership = 403', () => {
  assert.equal(resolveAccess({ user: owner, tenant: { kind: 'site', site: siteA }, site: siteA, membership: null }).status, 403);
  assert.equal(resolveAccess({ user: owner, tenant: { kind: 'site', site: siteA }, site: siteA, membership: { ...member, isActive: false } }).status, 403);
});

test('compound user on the admin address = 403', () => {
  const r = resolveAccess({ user: owner, tenant: { kind: 'admin', site: null }, site: null, membership: null });
  assert.equal(r.status, 403);
});

test('compound user with no site in the address = 400', () => {
  const r = resolveAccess({ user: owner, tenant: { kind: 'none', site: null }, site: null, membership: null });
  assert.equal(r.status, 400);
});

test('Elhelb member on the admin address: no site, Elhelb role', () => {
  const r = resolveAccess({ user: elhelb('OWNER'), tenant: { kind: 'admin', site: null }, site: null });
  assert.equal(r.ok, true);
  assert.equal(r.ctx.site, null);
  assert.equal(r.ctx.role, 'ELHELB_OWNER');
  assert.equal(r.ctx.isSystemAdmin, true);
});

test('Elhelb member with all sites can open any compound', () => {
  const r = resolveAccess({ user: { ...elhelb('ENGINEER'), allSites: true }, tenant: { kind: 'site', site: siteA }, site: siteA, adminAllowed: false });
  assert.equal(r.ok, true);
  assert.equal(r.ctx.site, siteA);
});

test('Elhelb member with chosen sites: only those', () => {
  const user = elhelb('SUPPORT');
  assert.equal(resolveAccess({ user, tenant: { kind: 'site', site: siteA }, site: siteA, adminAllowed: true }).ok, true);
  assert.equal(resolveAccess({ user, tenant: { kind: 'site', site: siteA }, site: siteA, adminAllowed: false }).status, 403);
});

test('unknown admin level is refused', () => {
  const r = resolveAccess({ user: { id: 'x', adminLevel: 'GOD' }, tenant: { kind: 'admin' }, site: null });
  assert.equal(r.ok, false);
});

test('resolver: kind none uses the only active site (old single-site behaviour)', async () => {
  const resolve = createAccessResolver({
    findMembership: async () => member,
    hasAdminAccess: async () => false,
    findOnlySite: async () => siteA,
  });
  const r = await resolve(owner, { kind: 'none', site: null });
  assert.equal(r.ok, true);
  assert.equal(r.ctx.site, siteA);
});

test('resolver: kind none with several sites = compound user must pick one (400); Elhelb member works admin-wide', async () => {
  const resolve = createAccessResolver({
    findMembership: async () => member,
    hasAdminAccess: async () => false,
    findOnlySite: async () => null,
  });
  assert.equal((await resolve(owner, { kind: 'none', site: null })).status, 400);
  const adminResult = await resolve(elhelb('OWNER'), { kind: 'none', site: null });
  assert.equal(adminResult.ok, true);
  assert.equal(adminResult.ctx.site, null);
});

test('resolver: only asks for the membership of the SAME site', async () => {
  const asked = [];
  const resolve = createAccessResolver({
    findMembership: async (u, s) => {
      asked.push([u, s]);
      return s === 'A' ? member : null;
    },
    hasAdminAccess: async () => false,
    findOnlySite: async () => null,
  });
  assert.equal((await resolve(owner, { kind: 'site', site: { id: 'B' } })).status, 403);
  assert.deepEqual(asked, [['u1', 'B']]);
});

test('Elhelb member with custom permissions gets exactly those; Owner is never trimmed', () => {
  const admin = { kind: 'admin', site: null };
  const eng = { ...elhelb('ENGINEER'), adminPermissions: ['sites:view', 'team:manage', 'bogus:x'] };
  const r = resolveAccess({ user: eng, tenant: admin, site: null });
  assert.deepEqual([...r.ctx.permissions].sort(), ['dashboard:view', 'profile:view', 'sites:view', 'team:manage']);
  const own = resolveAccess({ user: { ...elhelb('OWNER'), adminPermissions: [] }, tenant: admin, site: null });
  assert.ok(own.ctx.permissions.includes('team:manage'));
  const dflt = resolveAccess({ user: elhelb('ENGINEER'), tenant: admin, site: null });
  assert.ok(dflt.ctx.permissions.includes('devices:control'));
});
