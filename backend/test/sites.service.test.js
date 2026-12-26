const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const { hasPermission } = require('../src/constants/permissions');

const { prisma } = setup();
const siteService = require('../src/services/site.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const support = () => ctxFor(prisma, 'elhelbSupport', null);
const notFound = e => e.statusCode === 404;
const manager = {
  firstName: 'Mona',
  lastName: 'Manager',
  username: 'mona',
  phone: '01555555555',
  email: 'mona@x.com',
  password: 'secret123',
};

test('permissions: compound manager has no sites rights; Elhelb owner manages, support only views', () => {
  assert.equal(hasPermission('MANAGER', 'sites:view'), false);
  assert.equal(hasPermission('MANAGER', 'sites:manage'), false);
  assert.equal(hasPermission('ELHELB_ENGINEER', 'sites:manage'), false);
  assert.equal(hasPermission('ELHELB_OWNER', 'sites:manage'), true);
  assert.equal(hasPermission('ELHELB_SUPPORT', 'sites:view'), true);
  assert.equal(hasPermission('ELHELB_SUPPORT', 'sites:manage'), false);
});

test('create: site + first manager (MANAGER membership), audit rows belong to the NEW site', async () => {
  reset();
  const ctx = owner();
  const { site, manager: m } = await siteService.createSite(
    ctx,
    { name: 'Palm Hills', subdomain: 'palm-hills', manager },
    reqFor(ctx),
  );
  assert.equal(site.subdomain, 'palm-hills');
  assert.equal(site.status, 'ACTIVE');
  const ms = prisma.db.membership.filter(x => x.siteId === site.id);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].role, 'MANAGER');
  assert.equal(ms[0].userId, m.id);
  assert.equal(m.role, 'MANAGER');
  assert.equal(m.password, undefined);
  assert.equal(
    prisma.db.user.find(u => u.id === m.id).password,
    'hashed:secret123',
  );
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'SITE_CREATE').siteId,
    site.id,
  );
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'USER_CREATE').siteId,
    site.id,
  );
});

test('create: subdomain is lower-cased; the manager is optional', async () => {
  reset();
  const ctx = owner();
  const { site, manager: m } = await siteService.createSite(
    ctx,
    { name: 'Zed City', subdomain: '  Zed-City ' },
    reqFor(ctx),
  );
  assert.equal(site.subdomain, 'zed-city');
  assert.equal(m, null);
});

test('create: reserved, malformed or short subdomain = 400; name too short = 400', async () => {
  reset();
  const ctx = owner();
  for (const subdomain of [
    'admin',
    'www',
    'api',
    'ab',
    '-bad',
    'bad-',
    'has space',
    'a.b',
    'x'.repeat(31),
    '',
    undefined,
  ]) {
    await assert.rejects(
      siteService.createSite(
        ctx,
        { name: 'Valid Name', subdomain },
        reqFor(ctx),
      ),
      e => e.statusCode === 400,
      String(subdomain),
    );
  }
  await assert.rejects(
    siteService.createSite(
      ctx,
      { name: 'x', subdomain: 'good-one' },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  assert.equal(prisma.db.site.length, 2);
});

test('create: duplicate subdomain = 409 (any letter case)', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    siteService.createSite(
      ctx,
      { name: 'Dup', subdomain: 'CompoundA' },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
});

test('create: a manager that clashes (phone/username/email) = 409 and NO site is created', async () => {
  reset();
  const ctx = owner();
  const taken = prisma.db.user.find(u => u.id === 'ownerA');
  await assert.rejects(
    siteService.createSite(
      ctx,
      {
        name: 'New One',
        subdomain: 'new-one',
        manager: { ...manager, phone: taken.phone },
      },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  assert.equal(
    prisma.db.site.some(s => s.subdomain === 'new-one'),
    false,
  );
});

test('create: if the manager cannot be created after the site, the site is removed again', async () => {
  reset();
  const ctx = owner();
  const real = prisma.user.create;
  prisma.user.create = async () => {
    throw Object.assign(new Error('boom'), { statusCode: 500 });
  };
  await assert.rejects(
    siteService.createSite(
      ctx,
      { name: 'Half Done', subdomain: 'half-done', manager },
      reqFor(ctx),
    ),
    e => e.statusCode === 500,
  );
  prisma.user.create = real;
  assert.equal(
    prisma.db.site.some(s => s.subdomain === 'half-done'),
    false,
  );
});

test('list: Elhelb owner sees all compounds with counts; support sees only the chosen one', async () => {
  reset();
  const all = await siteService.getSites(owner());
  assert.deepEqual(all.sites.map(s => s.id).sort(), ['siteA', 'siteB']);
  const a = all.sites.find(s => s.id === 'siteA');
  assert.deepEqual(a.counts, { gates: 1, members: 4, vehicles: 2 });
  const mine = await siteService.getSites(support());
  assert.deepEqual(
    mine.sites.map(s => s.id),
    ['siteA'],
  );
  assert.equal(mine.total, 1);
});

test('list: health summary per compound (active gates, last plate read; device data null until S2)', async () => {
  reset();
  prisma.db.gate.push({
    id: 'gOffA',
    siteId: 'siteA',
    gateCode: 'X',
    isActive: false,
  });
  prisma.db.accessLog.push(
    { id: 'l1', siteId: 'siteA', createdAt: new Date('2099-01-01') },
    { id: 'l2', siteId: 'siteA', createdAt: new Date('2099-03-01') },
    { id: 'l3', siteId: 'siteB', createdAt: new Date('2099-05-01') },
  );
  const { sites } = await siteService.getSites(owner());
  const a = sites.find(s => s.id === 'siteA');
  const b = sites.find(s => s.id === 'siteB');
  assert.deepEqual(a.health, {
    gatesActive: 1,
    gatesOnline: null,
    gatesTotal: 2,
    lastPlateAt: new Date('2099-03-01'),
    camerasOnline: 0,
    camerasTotal: 0,
    version: null,
    openErrors: 0,
    machinesTotal: 0,
    machinesOffline: 0,
  });
  assert.equal(b.health.lastPlateAt.toISOString(), '2099-05-01T00:00:00.000Z');
  const mine = await siteService.getSites(support());
  assert.deepEqual(
    mine.sites.map(s => s.id),
    ['siteA'],
  );
});

test('get one: chosen-sites member gets 404 for a compound that is not his', async () => {
  reset();
  assert.equal((await siteService.getSiteById(support(), 'siteA')).id, 'siteA');
  await assert.rejects(siteService.getSiteById(support(), 'siteB'), notFound);
  await assert.rejects(siteService.getSiteById(owner(), 'nope'), notFound);
});

test('update: rename the placeholder subdomain; audit keeps before and after', async () => {
  reset();
  const ctx = owner();
  const updated = await siteService.updateSite(
    ctx,
    'siteA',
    { name: 'Palm A', subdomain: 'Palm-A' },
    reqFor(ctx),
  );
  assert.equal(updated.subdomain, 'palm-a');
  const log = prisma.db.auditLog.find(l => l.action === 'SITE_UPDATE');
  assert.equal(log.siteId, 'siteA');
  assert.equal(log.details.before.subdomain, 'compounda');
});

test('update: duplicate subdomain 409, invalid 400, nothing 400, keeping its own subdomain is fine', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    siteService.updateSite(
      ctx,
      'siteA',
      { subdomain: 'compoundb' },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  await assert.rejects(
    siteService.updateSite(ctx, 'siteA', { subdomain: 'admin' }, reqFor(ctx)),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    siteService.updateSite(ctx, 'siteA', {}, reqFor(ctx)),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    siteService.updateSite(ctx, 'siteA', { status: 'DELETED' }, reqFor(ctx)),
    e => e.statusCode === 400,
  );
  assert.equal(
    (
      await siteService.updateSite(
        ctx,
        'siteA',
        { subdomain: 'compounda' },
        reqFor(ctx),
      )
    ).subdomain,
    'compounda',
  );
});

test('suspend and re-activate are audited as their own actions', async () => {
  reset();
  const ctx = owner();
  assert.equal(
    (
      await siteService.updateSite(
        ctx,
        'siteB',
        { status: 'SUSPENDED' },
        reqFor(ctx),
      )
    ).status,
    'SUSPENDED',
  );
  await siteService.updateSite(ctx, 'siteB', { status: 'ACTIVE' }, reqFor(ctx));
  const actions = prisma.db.auditLog
    .filter(l => l.siteId === 'siteB')
    .map(l => l.action);
  assert.ok(actions.includes('SITE_SUSPENDED'));
  assert.ok(actions.includes('SITE_ACTIVE'));
});

test('update: a member with chosen sites cannot touch another compound', async () => {
  reset();
  const ctx = support();
  await assert.rejects(
    siteService.updateSite(ctx, 'siteB', { name: 'Hacked' }, reqFor(ctx)),
    notFound,
  );
  assert.equal(prisma.db.site.find(s => s.id === 'siteB').name, 'Compound B');
});

test('link: an account of compound B becomes an OWNER in compound A (own unit and car limit there)', async () => {
  reset();
  const ctx = owner();
  const r = await siteService.linkMember(
    ctx,
    'siteA',
    { identifier: 'ownerB', role: 'OWNER', unitCode: 'A-77', maxVehicles: 3 },
    reqFor(ctx),
  );
  assert.equal(r.role, 'OWNER');
  const mine = prisma.db.membership.filter(m => m.userId === 'ownerB');
  assert.equal(mine.length, 2);
  const inA = mine.find(m => m.siteId === 'siteA');
  assert.equal(inA.maxVehicles, 3);
  assert.equal(
    prisma.db.unit.find(u => u.siteId === 'siteA' && u.code === 'A-77').ownerId,
    'ownerB',
  );
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'MEMBER_LINK').siteId,
    'siteA',
  );
});

test('link: finds the account by phone or email; ROLLER means MANAGER', async () => {
  reset();
  const ctx = owner();
  const u = prisma.db.user.find(x => x.id === 'ownerB');
  const r = await siteService.linkMember(
    ctx,
    'siteA',
    { identifier: u.email, role: 'ROLLER' },
    reqFor(ctx),
  );
  assert.equal(
    prisma.db.membership.find(m => m.id === r.membershipId).role,
    'MANAGER',
  );
});

test('link: unknown account 404, already a member 409, owner without unit 400, Elhelb member 400, bad role 400', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    siteService.linkMember(
      ctx,
      'siteA',
      { identifier: 'ghost', role: 'SUPERVISOR' },
      reqFor(ctx),
    ),
    notFound,
  );
  await assert.rejects(
    siteService.linkMember(
      ctx,
      'siteA',
      { identifier: 'ownerA', role: 'OWNER', unitCode: 'A-1' },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  await assert.rejects(
    siteService.linkMember(
      ctx,
      'siteA',
      { identifier: 'ownerB', role: 'OWNER' },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    siteService.linkMember(
      ctx,
      'siteA',
      { identifier: 'elhelbSupport', role: 'SUPERVISOR' },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    siteService.linkMember(
      ctx,
      'siteA',
      { identifier: 'ownerB', role: 'ADMIN' },
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
});

test('link: into a compound the member may not see = 404', async () => {
  reset();
  await assert.rejects(
    siteService.linkMember(
      support(),
      'siteB',
      { identifier: 'ownerA', role: 'SUPERVISOR' },
      reqFor(support()),
    ),
    notFound,
  );
});
