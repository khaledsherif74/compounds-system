const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');
const { inWindow, findRule } = require('../src/utils/gateRules');

const { prisma, calls } = setup();
const settingsService = require('../src/services/settings.service');
const visitorService = require('../src/services/visitor.service');
const vehicleService = require('../src/services/vehicle.service');
const unitService = require('../src/services/unit.service');
const accessLogService = require('../src/services/accessLog.service');
const anprService = require('../src/services/anpr.service');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
  prisma.db.unit.push(
    {
      id: 'uA',
      siteId: 'siteA',
      code: 'A-1',
      type: 'Villa',
      ownerId: 'ownerA',
    },
    { id: 'uA2', siteId: 'siteA', code: 'A-2', type: 'villa ', ownerId: null },
    {
      id: 'uB',
      siteId: 'siteB',
      code: 'B-1',
      type: 'Villa',
      ownerId: 'ownerB',
    },
  );
};
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const RULES = {
  visitorsPerOwner: 2,
  householdPerUnit: 8,
  driversPerUnit: 1,
  maidsPerUnit: 1,
  carsPerUnit: 1,
  ownerLogDays: 1,
  blockVisitorsUnpaid: true,
  householdCanInvite: false,
  carChangeNeedsApproval: true,
  employeeOutsideHoursAlert: true,
  tenantsAddHousehold: true,
  gateCallSeconds: 30,
  gateCallAction: 'DENY',
};
const allDay = (extra = {}) => ({
  id: 'r1',
  gateId: 'gateA',
  direction: 'IN',
  days: 'ALL',
  from: '00:00',
  to: '00:00',
  who: 'EMPLOYEES',
  otherwise: 'DENY',
  ...extra,
});

test('who may see and change the settings', () => {
  assert.equal(hasPermission('MANAGER', P.SETTINGS_MANAGE), true);
  for (const role of ['OFFICE', 'SUPERVISOR', 'GUARD', 'OWNER', 'TENANT']) {
    assert.equal(hasPermission(role, P.SETTINGS_MANAGE), false, role);
    assert.equal(hasPermission(role, P.SETTINGS_VIEW), false, role);
  }
  assert.equal(hasPermission('ELHELB_SUPPORT', P.SETTINGS_VIEW), true);
  assert.equal(hasPermission('ELHELB_SUPPORT', P.SETTINGS_MANAGE), false);
});

test('site rules: defaults, saved per compound, audited, and used by visitors, cars and the owner log', async () => {
  reset();
  const before = await settingsService.getSettings(mgrA());
  assert.equal(before.rules.visitorsPerOwner, 4);
  assert.equal(before.rules.ownerLogDays, 3);

  await settingsService.saveSection(mgrA(), 'rules', RULES, reqFor(mgrA()));
  assert.equal((await settingsService.rulesFor('siteB')).visitorsPerOwner, 4);
  const a = prisma.db.auditLog.find(l => l.action === 'SETTINGS_CHANGED');
  assert.equal(a.siteId, 'siteA');
  assert.deepEqual(a.details.changed.sort(), [
    'carsPerUnit',
    'ownerLogDays',
    'visitorsPerOwner',
  ]);

  const owner = ctxFor(prisma, 'ownerA', 'siteA');
  for (const n of [1, 2]) {
    await visitorService.createPass(
      owner,
      { unitId: 'uA', visitorName: `G${n}` },
      reqFor(owner),
    );
  }
  await assert.rejects(
    visitorService.createPass(
      owner,
      { unitId: 'uA', visitorName: 'G3' },
      reqFor(owner),
    ),
    err(409),
  );

  prisma.db.membership.find(m => m.id === 'm-ownerA').maxVehicles = null;
  await assert.rejects(
    vehicleService.createVehicle(
      mgrA(),
      { ownerId: 'ownerA', plateLetters: 'س ص', plateNumbers: '999' },
      reqFor(mgrA()),
    ),
    err(400),
  );

  const day = 86400000;
  prisma.db.accessLog.push({
    id: 'old',
    siteId: 'siteA',
    vehicleId: 'carA',
    plateNumber: '1234',
    action: 'ENTRY',
    direction: 'GATE_IN',
    createdAt: new Date(Date.now() - 2 * day),
  });
  const mine = await accessLogService.getMyAccessLogs(owner, 1, 50);
  assert.ok(!mine.logs.some(l => l.id === 'old'));
});

test('gate rules: time window math (overnight, custom days, always)', () => {
  const r = { days: 'ALL', from: '22:00', to: '06:00' };
  assert.equal(inWindow(r, { weekday: 2, minutes: 23 * 60 }), true);
  assert.equal(inWindow(r, { weekday: 2, minutes: 5 * 60 }), true);
  assert.equal(inWindow(r, { weekday: 2, minutes: 12 * 60 }), false);
  const fri = { days: 'CUSTOM', customDays: [5], from: '10:00', to: '14:00' };
  assert.equal(inWindow(fri, { weekday: 5, minutes: 11 * 60 }), true);
  assert.equal(inWindow(fri, { weekday: 4, minutes: 11 * 60 }), false);
  assert.equal(
    inWindow(
      { days: 'SUN_THU', from: '00:00', to: '00:00' },
      { weekday: 6, minutes: 1 },
    ),
    false,
  );
  const rules = [
    allDay({ id: 'x', direction: 'OUT' }),
    allDay({ id: 'y', direction: 'BOTH' }),
  ];
  assert.equal(
    findRule(rules, 'gateA', 'IN', { weekday: 1, minutes: 60 }).id,
    'y',
  );
  assert.equal(
    findRule(rules, 'gateB', 'IN', { weekday: 1, minutes: 60 }),
    null,
  );
});

test('gate rules: owner car not opened when the rule is "employees only"; no rule = opens as before; other gate unaffected', async () => {
  reset();
  const open = await anprService.detectPlate({
    plate: 'ا ب ج 1234',
    gate: 'GA1',
  });
  assert.equal(open.action, 'entry_allowed');

  const body = {
    rules: [allDay()],
    holidaysAsFriday: true,
    supervisorApprovesFromPhone: true,
  };
  await settingsService.saveSection(mgrA(), 'gateRules', body, reqFor(mgrA()));
  calls.shelly.length = 0;
  const shut = await anprService.detectPlate({
    plate: 'ا ب ج 1234',
    gate: 'GA1',
  });
  assert.equal(shut.action, 'denied');
  assert.match(shut.reason, /gate rules/);
  assert.equal(calls.shelly.length, 0);
  const out = await anprService.detectPlate({
    plate: 'ا ب ج 1234',
    gate: 'GA1',
    direction: 'exit',
  });
  assert.equal(out.action, 'exit_allowed');

  await settingsService.saveSection(
    mgrA(),
    'gateRules',
    { ...body, rules: [allDay({ who: 'OWNERS_TENANTS' })] },
    reqFor(mgrA()),
  );
  assert.equal(
    (await anprService.detectPlate({ plate: 'ا ب ج 1234', gate: 'GA1' }))
      .action,
    'entry_allowed',
  );

  await assert.rejects(
    settingsService.saveSection(
      mgrA(),
      'gateRules',
      { ...body, rules: [allDay({ gateId: 'gateB' })] },
      reqFor(mgrA()),
    ),
    err(400),
  );
});

test('dropdown lists: "Other" values land in the list; in-use items can only be hidden; merge renames the data in this compound only', async () => {
  reset();
  const s = await settingsService.getSettings(mgrA());
  const villa = s.lists.unitTypes.items.find(i => i.value === 'Villa');
  assert.equal(villa.usedBy, 2);

  const u = await unitService.createUnit(
    mgrA(),
    { code: 'A-3', type: 'Penthouse' },
    reqFor(mgrA()),
  );
  assert.equal(u.type, 'Penthouse');
  const again = await unitService.createUnit(
    mgrA(),
    { code: 'A-4', type: 'penthouse' },
    reqFor(mgrA()),
  );
  assert.equal(again.type, 'Penthouse');
  let list = (await settingsService.getSettings(mgrA())).lists.unitTypes;
  const added = list.items.find(i => i.value === 'Penthouse');
  assert.equal(added.source, 'OTHER');
  assert.equal(added.hidden, false);
  assert.ok(
    !(
      await settingsService.getSettings(ctxFor(prisma, 'mgrB', 'siteB'))
    ).lists.unitTypes.items.some(i => i.value === 'Penthouse'),
  );

  const body = items => ({
    items,
    showOther: true,
    autoAdd: false,
    ownersCanUseOther: true,
  });
  const keepAll = list.items.map(({ value }) => ({ value }));
  await assert.rejects(
    settingsService.saveList(
      mgrA(),
      'unitTypes',
      body(keepAll.filter(i => i.value !== 'Villa')),
      reqFor(mgrA()),
    ),
    err(409),
  );
  await assert.rejects(
    settingsService.saveList(
      mgrA(),
      'unitTypes',
      body([...keepAll, { value: 'VILLA' }]),
      reqFor(mgrA()),
    ),
    err(400),
  );
  list = await settingsService.saveList(
    mgrA(),
    'unitTypes',
    body(
      keepAll
        .filter(i => i.value !== 'Shop')
        .map(i => (i.value === 'Villa' ? { ...i, hidden: true } : i)),
    ),
    reqFor(mgrA()),
  );
  assert.ok(!list.items.some(i => i.value === 'Shop'));
  const opts = await settingsService.getOptions(
    ctxFor(prisma, 'ownerA', 'siteA'),
  );
  assert.ok(!opts.unitTypes.values.includes('Villa'));

  await unitService.createUnit(
    mgrA(),
    { code: 'A-5', type: 'Studio' },
    reqFor(mgrA()),
  );
  list = (await settingsService.getSettings(mgrA())).lists.unitTypes;
  assert.equal(list.items.find(i => i.value === 'Studio').hidden, true);

  prisma.db.unit.push({
    id: 'uB2',
    siteId: 'siteB',
    code: 'B-2',
    type: 'Penthouse',
  });
  await settingsService.mergeList(
    mgrA(),
    'unitTypes',
    { from: ['Penthouse'], into: 'Villa' },
    reqFor(mgrA()),
  );
  assert.ok(
    prisma.db.unit
      .filter(x => x.siteId === 'siteA')
      .every(x => x.type !== 'Penthouse'),
  );
  assert.equal(prisma.db.unit.find(x => x.id === 'uB2').type, 'Penthouse');
  assert.ok(
    prisma.db.auditLog.some(
      l => l.action === 'LIST_MERGED' && l.details.rows === 2,
    ),
  );
  list = (await settingsService.getSettings(mgrA())).lists.unitTypes;
  const villaAt = list.items.findIndex(i => i.value === 'Villa');
  assert.equal(villaAt, 1, 'the kept item stays in its place');

  await settingsService.mergeList(
    mgrA(),
    'unitTypes',
    { from: ['Townhouse'], into: 'Town house' },
    reqFor(mgrA()),
  );
  list = (await settingsService.getSettings(mgrA())).lists.unitTypes;
  assert.equal(list.items[2].value, 'Town house');
  assert.ok(!list.items.some(i => i.value === 'Townhouse'));

  list = (await settingsService.getSettings(mgrA())).lists.unitTypes;
  await settingsService.saveList(
    mgrA(),
    'unitTypes',
    {
      items: list.items.map(({ value, hidden }) => ({ value, hidden })),
      showOther: false,
      autoAdd: true,
      ownersCanUseOther: true,
    },
    reqFor(mgrA()),
  );
  await assert.rejects(
    unitService.createUnit(
      mgrA(),
      { code: 'A-6', type: 'Igloo' },
      reqFor(mgrA()),
    ),
    err(400),
  );
});

test('car brand typed as "Other" lands in the car brands list', async () => {
  reset();
  prisma.db.membership.find(
    m => m.userId === 'ownerA' && m.siteId === 'siteA',
  ).maxVehicles = 5;
  const car = await vehicleService.createVehicle(
    mgrA(),
    {
      ownerId: 'ownerA',
      plateLetters: 'س ص',
      plateNumbers: '999',
      brand: 'lada',
      color: 'White',
    },
    reqFor(mgrA()),
  );
  assert.equal(car.brand, 'lada');
  const brands = (await settingsService.getSettings(mgrA())).lists.carBrands
    .items;
  assert.equal(brands.find(i => i.value === 'lada').source, 'OTHER');
});
