const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const siteService = require('../src/services/site.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.machine.push({
    id: 'mA',
    siteId: 'siteA',
    name: 'PC',
    keyHash: 'h',
    isActive: true,
  });
  prisma.db.camera.push({
    id: 'cA',
    siteId: 'siteA',
    machineId: 'mA',
    key: 'c',
    name: 'c',
  });
  prisma.db.systemError.push({
    id: 'eA',
    siteId: 'siteA',
    machineId: 'mA',
    kind: 'X',
    level: 'WARNING',
  });
  prisma.db.auditLog.push({
    id: 'aA',
    siteId: 'siteA',
    action: 'SITE_CREATE',
    createdAt: new Date(),
  });
};
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const inSite = (model, id = 'siteA') =>
  prisma.db[model].filter(r => r.siteId === id).length;

test('archive: data kept, address stops (status ARCHIVED), hidden from the list unless asked, audited', async () => {
  reset();
  const ctx = owner();
  await siteService.removeSite(ctx, 'siteA', { mode: 'archive' }, reqFor(ctx));
  assert.equal(prisma.db.site.find(s => s.id === 'siteA').status, 'ARCHIVED');
  assert.ok(
    inSite('vehicle') > 0 && inSite('gate') > 0 && inSite('accessLog') > 0,
  );
  assert.deepEqual(
    (await siteService.getSites(ctx)).sites.map(s => s.id),
    ['siteB'],
  );
  const all = await siteService.getSites(ctx, { includeArchived: true });
  assert.deepEqual(all.sites.map(s => s.id).sort(), ['siteA', 'siteB']);
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'SITE_ARCHIVED' && a.siteId === 'siteA',
    ),
  );
});

test('restore an archived compound = status ACTIVE again', async () => {
  reset();
  const ctx = owner();
  await siteService.removeSite(ctx, 'siteA', { mode: 'archive' }, reqFor(ctx));
  await siteService.updateSite(ctx, 'siteA', { status: 'ACTIVE' }, reqFor(ctx));
  assert.equal(prisma.db.site.find(s => s.id === 'siteA').status, 'ACTIVE');
});

test('delete forever: needs the exact name; removes the compound data, keeps the audit log and other compounds', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    siteService.removeSite(
      ctx,
      'siteA',
      { mode: 'delete', confirmName: 'wrong' },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  prisma.db.visitorPass.push({
    id: 'vp1',
    siteId: 'siteA',
    unitId: 'u',
    invitedById: 'ownerA',
  });
  const before = {
    B: inSite('vehicle', 'siteB'),
    audit: prisma.db.auditLog.length,
  };
  const result = await siteService.removeSite(
    ctx,
    'siteA',
    { mode: 'delete', confirmName: 'Compound A' },
    reqFor(ctx),
  );

  for (const model of [
    'accessLog',
    'vehicle',
    'gate',
    'membership',
    'machine',
    'camera',
    'systemError',
    'visitorPass',
    'siteRoleRights',
    'siteSettings',
    'importBatch',
    'siteCustomRole',
    'bannedPlate',
    'ownerRequest',
    'householdMember',
  ]) {
    assert.equal(inSite(model), 0, model);
  }
  assert.equal(
    prisma.db.adminSiteAccess.filter(a => a.siteId === 'siteA').length,
    0,
  );
  const ids = prisma.db.user.map(u => u.id);
  for (const gone of ['mgrA', 'supA', 'ownerA'])
    assert.ok(!ids.includes(gone), gone);
  assert.ok(
    ids.includes('ownerBoth') &&
      ids.includes('elhelbOwner') &&
      ids.includes('elhelbSupport'),
  );
  assert.equal(inSite('vehicle', 'siteB'), before.B);
  assert.ok(prisma.db.auditLog.some(a => a.id === 'aA'));
  assert.ok(
    prisma.db.auditLog.some(
      a => a.action === 'SITE_DELETED' && a.siteId === 'siteA',
    ),
  );
  const tomb = prisma.db.site.find(s => s.id === 'siteA');
  assert.equal(tomb.status, 'DELETED');
  assert.notEqual(tomb.subdomain, 'compounda');
  assert.ok(result.removed.vehicles > 0);

  assert.deepEqual(
    (await siteService.getSites(ctx, { includeArchived: true })).sites.map(
      s => s.id,
    ),
    ['siteB'],
  );
  await assert.rejects(
    siteService.getSiteById(ctx, 'siteA'),
    e => e.statusCode === 404,
  );
  await assert.rejects(
    siteService.updateSite(ctx, 'siteA', { status: 'ACTIVE' }, reqFor(ctx)),
    e => e.statusCode === 404,
  );
});

test('remove: a member with chosen compounds gets 404 for another compound', async () => {
  reset();
  const ctx = ctxFor(prisma, 'elhelbSupport', null);
  await assert.rejects(
    siteService.removeSite(ctx, 'siteB', { mode: 'archive' }, reqFor(ctx)),
    e => e.statusCode === 404,
  );
});

test('route: DELETE /sites/:id needs sites:manage (Owner level)', () => {
  const src = require('node:fs').readFileSync(
    require.resolve('../src/routes/site.routes.js'),
    'utf8',
  );
  assert.match(
    src,
    /router\.delete\(\s*'\/:id',\s*can\(PERMISSIONS\.SITES_MANAGE\)/,
  );
});
