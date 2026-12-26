const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');

const { prisma } = setup();
const importService = require('../src/services/import.service');
const reportService = require('../src/services/report.service');
const unitService = require('../src/services/unit.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.user.forEach((u, i) => {
    u.phone = `0150000000${i}`;
  });
  prisma.db.unit.push(
    {
      id: 'uA',
      siteId: 'siteA',
      code: 'A-108',
      type: 'Villa',
      ownerId: 'ownerA',
      createdAt: new Date(),
    },
    {
      id: 'uB',
      siteId: 'siteB',
      code: 'B-1',
      type: 'Villa',
      ownerId: 'ownerB',
      createdAt: new Date(),
    },
  );
};
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const phoneOf = id => prisma.db.user.find(u => u.id === id).phone;

const ROWS = () => [
  {
    row: 2,
    unitCode: 'B12-304',
    type: 'apartment',
    ownerName: 'Omar El Sayed',
    ownerPhone: 1227374636,
    plate: 'م ب ف ٧٩٣١',
    brand: 'Mercedes',
    colour: 'White',
  },
  {
    row: 3,
    unitCode: 'V-17',
    type: 'Villa',
    ownerName: 'Omar El Sayed',
    ownerPhone: '01227374636',
    tenantName: 'Tarek Nabil',
    tenantPhone: '01111111111',
  },
  {
    row: 4,
    unitCode: 'B12-305',
    type: 'Apartment',
    ownerPhone: phoneOf('ownerB'),
  },
  { row: 5, unitCode: 'a-108', type: 'Villa' },
  { row: 6, unitCode: 'B12-304', type: 'Villa' },
  { row: 7, unitCode: 'X-1', type: '' },
  {
    row: 8,
    unitCode: 'X-2',
    type: 'Villa',
    ownerName: 'Ali',
    ownerPhone: '0106421808',
  },
  { row: 9, unitCode: '', type: 'Villa' },
  { row: 10, unitCode: 'X-3', type: 'Castle' },
  {
    row: 11,
    unitCode: 'X-4',
    type: 'Villa',
    ownerName: 'Ali',
    ownerPhone: '01000000009',
    plate: 'م ب ف 7931',
    brand: 'Kia',
  },
  { row: 12, unitCode: 'X-5', type: 'Villa', ownerPhone: phoneOf('mgrA') },
  {
    row: 13,
    unitCode: 'X-6',
    type: 'Villa',
    plate: 'ا ب ج 1234',
    brand: 'Kia',
    ownerName: 'Z',
    ownerPhone: '01000000019',
  },
];

test('only management can import; reports for management and Elhelb support', () => {
  assert.equal(hasPermission('MANAGER', P.IMPORTS_MANAGE), true);
  for (const r of [
    'OFFICE',
    'SUPERVISOR',
    'GUARD',
    'OWNER',
    'ELHELB_SUPPORT',
  ]) {
    assert.equal(hasPermission(r, P.IMPORTS_MANAGE), false, r);
  }
  assert.equal(hasPermission('ELHELB_SUPPORT', P.REPORTS_VIEW), true);
  assert.equal(hasPermission('GUARD', P.REPORTS_VIEW), false);
});

test('preview: every row gets add / skip / error with a reason; nothing is saved', async () => {
  reset();
  const before = prisma.db.unit.length;
  const { rows, summary } = await importService.preview(mgrA(), {
    rows: ROWS(),
  });
  const by = n => rows.find(r => r.row === n);
  assert.equal(by(2).result, 'ADD');
  assert.equal(by(2).ownerPhone, '01227374636', 'leading 0 put back');
  assert.equal(by(2).type, 'Apartment', 'the list spelling');
  assert.equal(by(2).owner, 'NEW');
  assert.equal(by(3).owner, 'LINKED', 'same new owner as row 2');
  assert.equal(by(3).tenant, 'NEW');
  assert.equal(by(4).owner, 'LINKED_NEW_HERE');
  assert.deepEqual([by(5).result, by(5).why], ['SKIP', 'EXISTS']);
  assert.deepEqual(
    [by(6).result, by(6).why, by(6).firstRow],
    ['SKIP', 'DUPLICATE', 2],
  );
  assert.deepEqual(by(7).problems, ['TYPE_MISSING']);
  assert.deepEqual(by(8).problems, ['OWNER_PHONE_INVALID']);
  assert.deepEqual(by(9).problems, ['UNIT_CODE_EMPTY']);
  assert.deepEqual(by(10).problems, ['TYPE_UNKNOWN']);
  assert.deepEqual(by(11).problems, ['PLATE_TWICE']);
  assert.deepEqual(by(12).problems, ['OWNER_PHONE_OTHER_ROLE']);
  assert.deepEqual(by(13).problems, ['PLATE_USED']);
  assert.deepEqual(
    [
      summary.add,
      summary.skip,
      summary.errors,
      summary.newOwners,
      summary.linkedOwners,
    ],
    [3, 2, 7, 1, 2],
  );
  assert.equal(prisma.db.unit.length, before);
});

test('import adds only the good rows, links known people, audits; undo removes only what it added', async () => {
  reset();
  const ctx = mgrA();
  const { batch } = await importService.commit(
    ctx,
    { fileName: 'units.xlsx', rows: ROWS() },
    reqFor(ctx),
  );
  assert.deepEqual(
    [batch.added, batch.skipped, batch.errors, batch.canUndo],
    [3, 2, 7, true],
  );

  const unit = code =>
    prisma.db.unit.find(u => u.siteId === 'siteA' && u.code === code);
  const omar = prisma.db.user.find(u => u.phone === '01227374636');
  assert.equal(unit('B12-304').ownerId, omar.id);
  assert.equal(unit('V-17').ownerId, omar.id);
  assert.equal(unit('B12-305').ownerId, 'ownerB');
  assert.equal(
    prisma.db.user.find(u => u.id === 'ownerB').firstName,
    'ownerB',
    'known owner not changed',
  );
  assert.ok(
    prisma.db.membership.some(
      m => m.userId === 'ownerB' && m.siteId === 'siteA' && m.role === 'OWNER',
    ),
  );
  assert.equal(
    (await unitService.unitCodesOf('siteA', [omar.id])).get(omar.id),
    'B12-304, V-17',
  );
  const car = prisma.db.vehicle.find(v => v.ownerId === omar.id);
  assert.deepEqual(
    [car.plateNumbers, car.status, car.siteId],
    ['7931', 'APPROVED', 'siteA'],
  );
  const rent = prisma.db.tenancy.find(t => t.unitId === unit('V-17').id);
  assert.equal(rent.status, 'ACTIVE');
  assert.equal(unit('A-108').type, 'Villa', 'existing unit untouched');
  assert.ok(
    prisma.db.auditLog.some(
      l => l.action === 'IMPORT_DONE' && l.siteId === 'siteA',
    ),
  );
  assert.equal((await importService.history(ctx)).length, 1);
  assert.equal(
    (await importService.history(ctxFor(prisma, 'mgrB', 'siteB'))).length,
    0,
  );
  await assert.rejects(
    importService.undo(ctxFor(prisma, 'mgrB', 'siteB'), batch.id, {}),
    err(404),
  );

  prisma.db.vehicle.push({
    id: 'later',
    siteId: 'siteA',
    ownerId: omar.id,
    plateLettersNormalized: 'سص',
    plateNumbersNormalized: '1',
  });
  const res = await importService.undo(ctx, batch.id, reqFor(ctx));
  assert.deepEqual(res.kept, { memberships: 1, users: 1 });
  for (const code of ['B12-304', 'V-17', 'B12-305'])
    assert.equal(unit(code), undefined, code);
  assert.ok(prisma.db.user.some(u => u.id === omar.id));
  assert.equal(
    (await unitService.unitCodesOf('siteA', [omar.id])).get(omar.id),
    undefined,
    'kept owner no longer lists the removed units',
  );
  assert.ok(
    !prisma.db.user.some(u => u.phone === '01111111111'),
    'new tenant removed',
  );
  assert.ok(
    !prisma.db.membership.some(
      m => m.userId === 'ownerB' && m.siteId === 'siteA',
    ),
  );
  assert.ok(
    prisma.db.user.some(u => u.id === 'ownerB'),
    'a person who existed before is never deleted',
  );
  assert.ok(prisma.db.vehicle.some(v => v.id === 'later'));
  assert.ok(unit('A-108'));
  await assert.rejects(importService.undo(ctx, batch.id, {}), err(409));
});

test('undo ends after 24 hours; nothing good = 400', async () => {
  reset();
  const ctx = mgrA();
  const { batch } = await importService.commit(
    ctx,
    { fileName: 'f.csv', rows: ROWS().slice(0, 1) },
    reqFor(ctx),
  );
  prisma.db.importBatch.find(b => b.id === batch.id).createdAt = new Date(
    Date.now() - 25 * 3600 * 1000,
  );
  await assert.rejects(importService.undo(ctx, batch.id, {}), err(409));
  await assert.rejects(
    importService.commit(
      ctx,
      { fileName: 'f', rows: [{ row: 2, unitCode: 'A-108', type: 'Villa' }] },
      {},
    ),
    err(400),
  );
});

test('monthly report: busy hours, denied per weekday, top hosts, employee days; this compound only', async () => {
  reset();
  const at = iso => new Date(iso);
  prisma.db.vehicle.push({
    id: 'emp1',
    siteId: 'siteA',
    vehicleType: 'EMPLOYEE',
    employeeName: 'Nabil',
    employeeType: 'Guard',
    plateLetters: 'س',
    plateNumbers: '1',
  });
  prisma.db.accessLog.length = 0;
  prisma.db.accessLog.push(
    {
      siteId: 'siteA',
      action: 'ENTRY',
      vehicleId: 'emp1',
      createdAt: at('2026-10-05T06:30:00Z'),
    },
    {
      siteId: 'siteA',
      action: 'ENTRY',
      vehicleId: 'emp1',
      createdAt: at('2026-10-05T10:00:00Z'),
    },
    {
      siteId: 'siteA',
      action: 'ENTRY',
      vehicleId: 'emp1',
      createdAt: at('2026-10-06T06:30:00Z'),
    },
    {
      siteId: 'siteA',
      action: 'DENIED',
      vehicleId: null,
      createdAt: at('2026-10-09T12:00:00Z'),
    },
    {
      siteId: 'siteA',
      action: 'EXIT',
      vehicleId: 'carA',
      createdAt: at('2026-11-01T12:00:00Z'),
    },
    {
      siteId: 'siteB',
      action: 'DENIED',
      vehicleId: null,
      createdAt: at('2026-10-09T12:00:00Z'),
    },
  );
  prisma.db.visitorPass.push(
    { siteId: 'siteA', unitId: 'uA', day: '2026-10-03' },
    { siteId: 'siteA', unitId: 'uA', day: '2026-10-30' },
    { siteId: 'siteA', unitId: 'uA', day: '2026-11-01' },
    { siteId: 'siteB', unitId: 'uB', day: '2026-10-03' },
  );
  const r = await reportService.monthly(mgrA(), '2026-10');
  assert.deepEqual(
    [
      r.summary.entries,
      r.summary.exits,
      r.summary.denied,
      r.summary.visitorPasses,
    ],
    [3, 0, 1, 2],
  );
  assert.equal(
    r.busyHours.reduce((a, b) => a + b, 0),
    3,
  );
  assert.equal(r.deniedByWeekday[5], 1);
  assert.deepEqual(r.topHosts, [
    { unitCode: 'A-108', owner: 'ownerA Test', visitors: 2 },
  ]);
  assert.equal(r.attendance.find(a => a.name === 'Nabil').days, 2);
});
