const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const { hasPermission } = require('../src/constants/permissions');

const { prisma } = setup();
const teamService = require('../src/services/team.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
};
const owner = () => ctxFor(prisma, 'elhelbOwner', null);
const notFound = e => e.statusCode === 404;
const person = (n, extra = {}) => ({
  firstName: 'Team',
  lastName: `Member${n}`,
  username: `team${n}`,
  phone: `0166000000${n}`,
  email: `team${n}@elhelb.com`,
  password: 'secret123',
  ...extra,
});
const accessOf = id =>
  prisma.db.adminSiteAccess
    .filter(a => a.userId === id)
    .map(a => a.siteId)
    .sort();

test('permissions: only the Elhelb Owner level manages the team', () => {
  assert.equal(hasPermission('ELHELB_OWNER', 'team:manage'), true);
  for (const r of [
    'ELHELB_ENGINEER',
    'ELHELB_SUPPORT',
    'MANAGER',
    'SUPERVISOR',
    'OWNER',
  ]) {
    assert.equal(hasPermission(r, 'team:manage'), false, r);
  }
});

test('list: only Elhelb members, never compound people', async () => {
  reset();
  const { members, total } = await teamService.getTeam(owner());
  assert.equal(total, 2);
  assert.deepEqual(members.map(m => m.id).sort(), [
    'elhelbOwner',
    'elhelbSupport',
  ]);
  assert.equal(
    members.every(m => m.password === undefined),
    true,
  );
  const support = members.find(m => m.id === 'elhelbSupport');
  assert.deepEqual(support.siteIds, ['siteA']);
  assert.equal(support.role, 'ELHELB_SUPPORT');
});

test('create engineer with all compounds', async () => {
  reset();
  const ctx = owner();
  const m = await teamService.createMember(
    ctx,
    person(1, { adminLevel: 'ENGINEER', allSites: true }),
    reqFor(ctx),
  );
  assert.equal(m.adminLevel, 'ENGINEER');
  assert.equal(m.allSites, true);
  assert.deepEqual(m.siteIds, []);
  assert.equal(m.password, undefined);
  assert.equal(
    prisma.db.user.find(u => u.id === m.id).password,
    'hashed:secret123',
  );
  assert.equal(
    prisma.db.membership.some(x => x.userId === m.id),
    false,
  );
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'TEAM_CREATE').entityId,
    m.id,
  );
});

test('create support with chosen compounds', async () => {
  reset();
  const ctx = owner();
  const m = await teamService.createMember(
    ctx,
    person(2, {
      adminLevel: 'SUPPORT',
      allSites: false,
      siteIds: ['siteA', 'siteB'],
    }),
    reqFor(ctx),
  );
  assert.deepEqual(accessOf(m.id), ['siteA', 'siteB']);
  assert.equal(m.allSites, false);
});

test('create: Owner level always gets all compounds, even if told otherwise', async () => {
  reset();
  const ctx = owner();
  const m = await teamService.createMember(
    ctx,
    person(3, { adminLevel: 'OWNER', allSites: false, siteIds: ['siteA'] }),
    reqFor(ctx),
  );
  assert.equal(m.allSites, true);
  assert.deepEqual(accessOf(m.id), []);
});

test('create: chosen sites are required and must exist; level must be valid', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(4, { adminLevel: 'SUPPORT', allSites: false }),
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(5, { adminLevel: 'SUPPORT', siteIds: [] }),
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(6, { adminLevel: 'SUPPORT', siteIds: ['siteA', 'ghost'] }),
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(7, { adminLevel: 'GOD', allSites: true }),
      reqFor(ctx),
    ),
    e => e.statusCode === 400,
  );
  assert.equal(
    prisma.db.user.some(u => u.username === 'team4' || u.username === 'team7'),
    false,
  );
});

test('create: username, phone or email already used anywhere = 409', async () => {
  reset();
  const ctx = owner();
  const taken = prisma.db.user.find(u => u.id === 'ownerA');
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(8, { adminLevel: 'ENGINEER', allSites: true, username: 'ownerA' }),
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  await assert.rejects(
    teamService.createMember(
      ctx,
      person(9, { adminLevel: 'ENGINEER', allSites: true, phone: taken.phone }),
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
});

test('get one: a compound person is not a team member (404)', async () => {
  reset();
  await assert.rejects(teamService.getMember(owner(), 'ownerA'), notFound);
  await assert.rejects(
    teamService.updateMember(
      owner(),
      'ownerA',
      { firstName: 'x' },
      reqFor(owner()),
    ),
    notFound,
  );
  await assert.rejects(
    teamService.setActive(owner(), 'ownerA', false, reqFor(owner())),
    notFound,
  );
  await assert.rejects(
    teamService.deleteMember(owner(), 'ownerA', reqFor(owner())),
    notFound,
  );
  assert.equal(
    prisma.db.user.some(u => u.id === 'ownerA'),
    true,
  );
});

test('update: change the chosen compounds (replaced, not added)', async () => {
  reset();
  const ctx = owner();
  const m = await teamService.updateMember(
    ctx,
    'elhelbSupport',
    { siteIds: ['siteB'] },
    reqFor(ctx),
  );
  assert.deepEqual(m.siteIds, ['siteB']);
  assert.deepEqual(accessOf('elhelbSupport'), ['siteB']);
});

test('update: promote to all compounds clears the chosen list; level change keeps data consistent', async () => {
  reset();
  const ctx = owner();
  const m = await teamService.updateMember(
    ctx,
    'elhelbSupport',
    { adminLevel: 'ENGINEER', allSites: true },
    reqFor(ctx),
  );
  assert.equal(m.adminLevel, 'ENGINEER');
  assert.equal(m.allSites, true);
  assert.deepEqual(accessOf('elhelbSupport'), []);
});

test('update: moving to a level that needs chosen sites without any = 400', async () => {
  reset();
  const ctx = owner();
  const eng = await teamService.createMember(
    ctx,
    person(10, { adminLevel: 'ENGINEER', allSites: true }),
    reqFor(ctx),
  );
  await assert.rejects(
    teamService.updateMember(ctx, eng.id, { allSites: false }, reqFor(ctx)),
    e => e.statusCode === 400,
  );
});

test('update: the last active Owner cannot be demoted; with a second Owner it can', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    teamService.updateMember(
      ctx,
      'elhelbOwner',
      { adminLevel: 'ENGINEER', allSites: true },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  const second = await teamService.createMember(
    ctx,
    person(11, { adminLevel: 'OWNER' }),
    reqFor(ctx),
  );
  const demoted = await teamService.updateMember(
    ctx,
    'elhelbOwner',
    { adminLevel: 'ENGINEER', allSites: true },
    reqFor(ctx),
  );
  assert.equal(demoted.adminLevel, 'ENGINEER');
  const ctx2 = ctxFor(prisma, second.id, null);
  await assert.rejects(
    teamService.updateMember(
      ctx2,
      second.id,
      { adminLevel: 'SUPPORT', siteIds: ['siteA'] },
      reqFor(ctx2),
    ),
    e => e.statusCode === 409,
  );
});

test('update: identity rules (unique phone, password hashed, never in audit)', async () => {
  reset();
  const ctx = owner();
  const taken = prisma.db.user.find(u => u.id === 'ownerA');
  await assert.rejects(
    teamService.updateMember(
      ctx,
      'elhelbSupport',
      { phone: taken.phone },
      reqFor(ctx),
    ),
    e => e.statusCode === 409,
  );
  await teamService.updateMember(
    ctx,
    'elhelbSupport',
    { password: 'brand-new-pass' },
    reqFor(ctx),
  );
  assert.equal(
    prisma.db.user.find(u => u.id === 'elhelbSupport').password,
    'hashed:brand-new-pass',
  );
  const log = prisma.db.auditLog.find(l => l.action === 'TEAM_UPDATE');
  assert.equal(JSON.stringify(log.details).includes('brand-new-pass'), false);
});

test('turn off everywhere: the account is switched off; Owner and yourself cannot be switched off', async () => {
  reset();
  const ctx = owner();
  const eng = await teamService.createMember(
    ctx,
    person(12, { adminLevel: 'ENGINEER', allSites: true }),
    reqFor(ctx),
  );
  const off = await teamService.setActive(ctx, eng.id, false, reqFor(ctx));
  assert.equal(off.isActive, false);
  assert.equal(prisma.db.user.find(u => u.id === eng.id).isActive, false);
  assert.ok(
    prisma.db.auditLog.some(
      l => l.action === 'TEAM_DISABLE' && l.entityId === eng.id,
    ),
  );
  const on = await teamService.setActive(ctx, eng.id, true, reqFor(ctx));
  assert.equal(on.isActive, true);
  await assert.rejects(
    teamService.setActive(ctx, 'elhelbOwner', false, reqFor(ctx)),
    e => e.statusCode === 403,
  );
  const second = await teamService.createMember(
    ctx,
    person(13, { adminLevel: 'OWNER' }),
    reqFor(ctx),
  );
  const ctx2 = ctxFor(prisma, second.id, null);
  await assert.rejects(
    teamService.setActive(ctx2, second.id, false, reqFor(ctx2)),
    e => e.statusCode === 403,
  );
  assert.equal(prisma.db.user.find(u => u.id === 'elhelbOwner').isActive, true);
});

test('delete: support member can be deleted (access rows go too); Owner and yourself cannot', async () => {
  reset();
  const ctx = owner();
  await teamService.deleteMember(ctx, 'elhelbSupport', reqFor(ctx));
  assert.equal(
    prisma.db.user.some(u => u.id === 'elhelbSupport'),
    false,
  );
  await assert.rejects(
    teamService.deleteMember(ctx, 'elhelbOwner', reqFor(ctx)),
    e => e.statusCode === 403,
  );
  assert.ok(
    prisma.db.auditLog.some(
      l => l.action === 'TEAM_DELETE' && l.entityId === 'elhelbSupport',
    ),
  );
});

test('an Owner cannot be switched off by ANOTHER Owner either (not only by himself)', async () => {
  reset();
  const ctx = owner();
  const second = await teamService.createMember(
    ctx,
    person(14, { adminLevel: 'OWNER' }),
    reqFor(ctx),
  );
  const ctx2 = ctxFor(prisma, second.id, null);
  await assert.rejects(
    teamService.setActive(ctx2, 'elhelbOwner', false, reqFor(ctx2)),
    e => e.statusCode === 403 && /Owner cannot be switched off/.test(e.message),
  );
  assert.equal(prisma.db.user.find(u => u.id === 'elhelbOwner').isActive, true);
});

test('an Owner cannot be deleted by ANOTHER Owner either', async () => {
  reset();
  const ctx = owner();
  const second = await teamService.createMember(
    ctx,
    person(15, { adminLevel: 'OWNER' }),
    reqFor(ctx),
  );
  const ctx2 = ctxFor(prisma, second.id, null);
  await assert.rejects(
    teamService.deleteMember(ctx2, 'elhelbOwner', reqFor(ctx2)),
    e => e.statusCode === 403 && /Owner cannot be deleted/.test(e.message),
  );
});

test('nobody can delete or switch off his own account (checked on a non-Owner, so the Owner rule is not what stops it)', async () => {
  reset();
  const ctx = owner();
  const eng = await teamService.createMember(
    ctx,
    person(16, { adminLevel: 'ENGINEER', allSites: true }),
    reqFor(ctx),
  );
  const own = ctxFor(prisma, eng.id, null);
  await assert.rejects(
    teamService.deleteMember(own, eng.id, reqFor(own)),
    e => e.statusCode === 403 && /yourself/.test(e.message),
  );
  await assert.rejects(
    teamService.setActive(own, eng.id, false, reqFor(own)),
    e => e.statusCode === 403 && /yourself/.test(e.message),
  );
  assert.equal(prisma.db.user.find(u => u.id === eng.id).isActive, true);
});
