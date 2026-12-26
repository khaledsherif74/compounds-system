const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');
const { dayInfo } = require('../src/utils/day');

const { prisma } = setup();
const visitorService = require('../src/services/visitor.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.unit.push(
    { id: 'uA1', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' },
    { id: 'uA2', siteId: 'siteA', code: 'A-2', ownerId: 'ownerBoth' },
    { id: 'uB1', siteId: 'siteB', code: 'B-1', ownerId: 'ownerB' },
  );
};
const err = code => e => e.statusCode === code;
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const guest = (n = 1) => ({
  unitId: 'uA1',
  visitorName: `Guest ${n}`,
  kind: 'GUEST',
});

test('day in the compound time zone: Cairo midnight, not server midnight', () => {
  const d = dayInfo(new Date('2026-11-21T22:30:00Z'), 'Africa/Cairo');
  assert.equal(d.day, '2026-11-22');
  assert.equal(d.start.toISOString(), '2026-11-21T22:00:00.000Z');
  assert.equal(d.end.toISOString(), '2026-11-22T21:59:59.999Z');
});

test('permissions: residents create passes, management and guards view them', () => {
  assert.equal(hasPermission('OWNER', P.VISITORS_CREATE), true);
  assert.equal(hasPermission('TENANT', P.VISITORS_CREATE), true);
  assert.equal(hasPermission('OWNER', P.VISITORS_VIEW), false);
  assert.equal(hasPermission('SUPERVISOR', P.VISITORS_VIEW), true);
  assert.equal(hasPermission('MANAGER', P.VISITORS_VIEW), true);
  assert.equal(hasPermission('MANAGER', P.VISITORS_CREATE), true);
});

test('an owner creates a pass for his unit: ends at midnight, secret code, audited without the code', async () => {
  reset();
  const ctx = owner();
  const pass = await visitorService.createPass(ctx, guest(), reqFor(ctx));
  assert.match(pass.code, /^[a-f0-9]{32}$/);
  assert.equal(pass.validUntil.getTime(), dayInfo(new Date()).end.getTime());
  assert.equal(pass.slot, 1);
  const row = prisma.db.auditLog.find(a => a.action === 'VISITOR_PASS_CREATED');
  assert.ok(row);
  assert.equal(JSON.stringify(row).includes(pass.code), false);
});

test('4 passes per unit per day, the 5th is refused (409)', async () => {
  reset();
  const ctx = owner();
  for (let n = 1; n <= 4; n += 1)
    await visitorService.createPass(ctx, guest(n), reqFor(ctx));
  await assert.rejects(
    visitorService.createPass(ctx, guest(5), reqFor(ctx)),
    err(409),
  );
  for (const p of prisma.db.visitorPass) p.day = '2000-01-01';
  await visitorService.createPass(ctx, guest(6), reqFor(ctx));
});

test('only for my own unit (owner or active tenant), never another compound', async () => {
  reset();
  const ctx = owner();
  await assert.rejects(
    visitorService.createPass(ctx, { ...guest(), unitId: 'uA2' }, reqFor(ctx)),
    err(404),
  );
  await assert.rejects(
    visitorService.createPass(ctx, { ...guest(), unitId: 'uB1' }, reqFor(ctx)),
    err(404),
  );
  prisma.db.unit.push({
    id: 'uB9',
    siteId: 'siteB',
    code: 'B-9',
    ownerId: 'ownerBoth',
  });
  const bothA = ctxFor(prisma, 'ownerBoth', 'siteA');
  await assert.rejects(
    visitorService.createPass(
      bothA,
      { ...guest(), unitId: 'uB9' },
      reqFor(bothA),
    ),
    err(404),
  );
  prisma.db.user.push({
    id: 'ten',
    firstName: 'Ten',
    lastName: 'Ant',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'm-ten',
    userId: 'ten',
    siteId: 'siteA',
    role: 'TENANT',
    isActive: true,
  });
  prisma.db.tenancy.push({
    id: 't1',
    siteId: 'siteA',
    unitId: 'uA2',
    tenantId: 'ten',
    status: 'ACTIVE',
  });
  const tctx = ctxFor(prisma, 'ten', 'siteA');
  const pass = await visitorService.createPass(
    tctx,
    { ...guest(), unitId: 'uA2' },
    reqFor(tctx),
  );
  assert.equal(pass.unitId, 'uA2');
  prisma.db.tenancy[0].status = 'ENDED';
  await assert.rejects(
    visitorService.createPass(
      tctx,
      { ...guest(2), unitId: 'uA2' },
      reqFor(tctx),
    ),
    err(404),
  );
});

test('list: management sees all passes of its compound without the secret code; owner sees only his own', async () => {
  reset();
  const ctx = owner();
  await visitorService.createPass(ctx, guest(), reqFor(ctx));
  const both = ctxFor(prisma, 'ownerBoth', 'siteA');
  await visitorService.createPass(
    both,
    { ...guest(), unitId: 'uA2' },
    reqFor(both),
  );
  const ownerB = ctxFor(prisma, 'ownerB', 'siteB');
  await visitorService.createPass(
    ownerB,
    { ...guest(), unitId: 'uB1' },
    reqFor(ownerB),
  );

  const { passes } = await visitorService.getPasses(
    ctxFor(prisma, 'mgrA', 'siteA'),
    {},
  );
  assert.equal(passes.length, 2);
  assert.ok(passes.every(p => !('code' in p)));
  assert.deepEqual(passes.map(p => p.unitCode).sort(), ['A-1', 'A-2']);
  assert.equal(passes.find(p => p.unitCode === 'A-1').invitedBy, 'ownerA Test');

  const mine = await visitorService.getPasses(ctx, {});
  assert.equal(mine.passes.length, 1);
  assert.ok(mine.passes[0].code);
});

test('management can add a visitor for any unit of its own compound only', async () => {
  reset();
  const mgr = ctxFor(prisma, 'mgrA', 'siteA');
  const pass = await visitorService.createPass(mgr, guest(), reqFor(mgr));
  assert.equal(pass.invitedById, 'mgrA');
  await assert.rejects(
    visitorService.createPass(mgr, { ...guest(), unitId: 'uB1' }, reqFor(mgr)),
    err(404),
  );
});

test('status: not yet, arrived, left, expired', () => {
  const now = new Date('2026-11-21T12:00:00Z');
  const later = new Date('2026-11-21T21:59:59Z');
  const s = p => visitorService.passStatus({ validUntil: later, ...p }, now);
  assert.equal(s({}), 'NOT_YET');
  assert.equal(s({ arrivedAt: now }), 'ARRIVED');
  assert.equal(s({ arrivedAt: now, leftAt: now }), 'LEFT');
  assert.equal(s({ validUntil: new Date('2026-11-21T11:00:00Z') }), 'EXPIRED');
});

test('routes: no cancel/delete route; create needs visitors:create, list needs view or create', () => {
  const src = require('node:fs').readFileSync(
    require.resolve('../src/routes/visitor.routes.js'),
    'utf8',
  );
  assert.doesNotMatch(src, /router\.(delete|patch)/);
  assert.match(
    src,
    /router\.post\(\s*'\/',\s*can\(PERMISSIONS\.VISITORS_CREATE\)/,
  );
  assert.match(
    src,
    /router\.get\(\s*'\/',\s*can\(PERMISSIONS\.VISITORS_VIEW, PERMISSIONS\.VISITORS_CREATE\)/,
  );
});

test('two passes at the same moment: the one that lost slot 1 takes the next slot (not an error)', async () => {
  reset();
  const ctx = owner();
  const real = prisma.visitorPass.create;
  let calls = 0;
  prisma.visitorPass.create = async args => {
    calls += 1;
    if (calls === 1) {
      await real({ data: { ...args.data, id: 'other', code: 'x'.repeat(32) } });
      throw Object.assign(new Error('Unique constraint failed'), {
        code: 'P2002',
      });
    }
    return real(args);
  };
  try {
    const pass = await visitorService.createPass(ctx, guest(), reqFor(ctx));
    assert.equal(pass.slot, 2);
  } finally {
    prisma.visitorPass.create = real;
  }
});
