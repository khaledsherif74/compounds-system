const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma, calls } = setup();
const unitService = require('../src/services/unit.service');
const visitorService = require('../src/services/visitor.service');
const qrScan = require('../src/services/qrScan.service');
const anprService = require('../src/services/anpr.service');
const alertService = require('../src/services/alert.service');
const tenancyService = require('../src/services/tenancy.service');

const machineA = { id: 'mA', siteId: 'siteA' };
const machineB = { id: 'mB', siteId: 'siteB' };
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const owner = () => ctxFor(prisma, 'ownerA', 'siteA');
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
  prisma.db.unit.push({
    id: 'uA',
    siteId: 'siteA',
    code: 'A-1',
    type: 'Villa',
    ownerId: 'ownerA',
  });
  alertService.resetQuiet();
};
const freshLogs = () =>
  prisma.db.accessLog.forEach(l => (l.createdAt = new Date()));
const newPass = async name =>
  visitorService.createPass(
    owner(),
    { unitId: 'uA', visitorName: name },
    reqFor(owner()),
  );

test('household limits: management sets each number, also below the usual; other compounds cannot', async () => {
  reset();
  const limits = { FAMILY: 2, DRIVER: 0, MAID: 3 };
  await assert.rejects(
    unitService.setLimits(ctxFor(prisma, 'mgrB', 'siteB'), 'uA', limits, {}),
    err(404),
  );
  await unitService.setLimits(mgrA(), 'uA', limits, reqFor(mgrA()));
  const household = require('../src/services/household.service');
  assert.deepEqual((await household.listForUnit(mgrA(), 'uA')).limits, limits);
  await assert.rejects(
    household.add(
      owner(),
      { unitId: 'uA', kind: 'DRIVER', fullName: 'D D', phone: '01000000077', idFront: 'x' },
      {},
    ),
    /already has 0 of 0/,
  );
});

test('pause services: reason needed, owner cannot make passes, resume, audited, this compound only', async () => {
  reset();
  await assert.rejects(
    unitService.setServices(
      mgrA(),
      'uA',
      { visitorsPaused: true, reason: '' },
      {},
    ),
    err(400),
  );
  await unitService.setServices(
    mgrA(),
    'uA',
    { visitorsPaused: true, reason: 'Fees not paid' },
    reqFor(mgrA()),
  );
  await assert.rejects(
    unitService.setServices(
      mgrA(),
      'uA',
      { visitorsPaused: true, reason: 'again' },
      {},
    ),
    err(409),
  );
  await assert.rejects(newPass('Guest'), err(403));
  await assert.rejects(
    unitService.setServices(
      ctxFor(prisma, 'mgrB', 'siteB'),
      'uA',
      { visitorsPaused: false },
      {},
    ),
    err(404),
  );
  await unitService.setServices(mgrA(), 'uA', { visitorsPaused: false }, {});
  assert.ok(await newPass('Guest'));
  assert.deepEqual(
    prisma.db.auditLog
      .filter(l => l.action.startsWith('UNIT_SERVICES'))
      .map(l => l.action),
    ['UNIT_SERVICES_PAUSED', 'UNIT_SERVICES_RESUMED'],
  );
});

test('QR scanner: a pass lets the guest in once and out once; unknown, used, paused and other-compound codes are refused', async () => {
  reset();
  const pass = await newPass('Nour');
  const r = await qrScan.scan(machineA, { code: pass.code, gateCode: 'GA1' });
  assert.deepEqual(
    [r.action, r.visitor, r.unit, r.gateOpened],
    ['entry_allowed', 'Nour', 'A-1', true],
  );
  assert.deepEqual(calls.shelly, [['RA-IN', 0]]);
  assert.equal(prisma.db.accessLog.find(l => l.id === r.logId).method, 'QR');
  assert.ok(prisma.db.visitorPass.find(p => p.id === pass.id).arrivedAt);
  assert.equal(
    (await qrScan.scan(machineA, { code: pass.code, gateCode: 'GA1' })).reason,
    'This pass was already used to come in.',
  );
  assert.equal(
    (
      await qrScan.scan(machineA, {
        code: pass.code,
        gateCode: 'GA1',
        direction: 'exit',
      })
    ).action,
    'exit_allowed',
  );
  assert.equal(
    (
      await qrScan.scan(machineA, {
        code: pass.code,
        gateCode: 'GA1',
        direction: 'exit',
      })
    ).reason,
    'This guest already left.',
  );
  assert.equal(
    (await qrScan.scan(machineA, { code: 'nope-nope-nope', gateCode: 'GA1' }))
      .reason,
    'Unknown QR code.',
  );
  assert.equal(
    (await qrScan.scan(machineB, { code: pass.code, gateCode: 'GB1' })).reason,
    'Unknown QR code.',
    'a pass only works in its compound',
  );
  await assert.rejects(
    qrScan.scan(machineA, { code: pass.code, gateCode: 'GB1' }),
    err(400),
  );

  const late = await newPass('Late');
  prisma.db.visitorPass.find(p => p.id === late.id).day = '2000-01-01';
  assert.equal(
    (await qrScan.scan(machineA, { code: late.code, gateCode: 'GA1' })).reason,
    'This pass is for another day.',
  );
  const paused = await newPass('Paused');
  const inside = await newPass('Inside');
  prisma.db.visitorPass.find(p => p.id === inside.id).arrivedAt = new Date();
  prisma.db.unit.find(u => u.id === 'uA').visitorsPaused = true;
  assert.equal(
    (await qrScan.scan(machineA, { code: paused.code, gateCode: 'GA1' }))
      .reason,
    qrScan.PAUSED,
  );
  assert.equal(
    (
      await qrScan.scan(machineA, {
        code: inside.code,
        gateCode: 'GA1',
        direction: 'exit',
      })
    ).action,
    'exit_allowed',
    'a guest already inside can leave while passes are paused',
  );
  assert.equal(
    calls.shelly.length,
    3,
    'only the good entry and exits pulsed the gate',
  );
});

test('QR then plate within 5 s: one visit, the plate joins it, no second pulse; after 5 s the plate is on its own', async () => {
  reset();
  const pass = await newPass('Hany');
  const r = await qrScan.scan(machineA, { code: pass.code, gateCode: 'GA1' });
  freshLogs();
  const plate = await anprService.detectPlate({
    plate: 'س ص ع 777',
    gate: 'GA1',
  });
  assert.deepEqual(
    [plate.action, plate.logId, calls.shelly.length],
    ['entry_allowed', r.logId, 1],
  );
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  assert.deepEqual([log.method, log.plateNumber], ['QR_PLATE', 'س ص ع 777']);
  assert.equal(
    prisma.db.visitorPass.find(p => p.id === pass.id).plateNumber,
    'س ص ع 777',
  );
  const accessLogService = require('../src/services/accessLog.service');
  const shown = await accessLogService.getAccessLog(mgrA(), r.logId);
  assert.deepEqual(
    [shown.personType, shown.owner, shown.unit, shown.method],
    ['VISITOR', 'Hany', 'A-1', 'QR_PLATE'],
  );
  assert.equal(
    prisma.db.accessLog.filter(l => l.action === 'DENIED').length,
    0,
  );

  log.createdAt = new Date(Date.now() - 6000);
  log.method = 'QR';
  log.plateNumber = '—';
  assert.equal(
    (await anprService.detectPlate({ plate: 'س ص ع 778', gate: 'GA1' })).action,
    'denied',
  );
});

test('plate then QR within 5 s: the QR turns the refused plate read into the visit', async () => {
  reset();
  const pass = await newPass('Mona');
  const plate = await anprService.detectPlate({
    plate: 'ق ق ق 111',
    gate: 'GA1',
  });
  assert.equal(plate.action, 'denied');
  freshLogs();
  const r = await qrScan.scan(machineA, { code: pass.code, gateCode: 'GA1' });
  assert.equal(r.logId, plate.logId);
  assert.equal(r.plate, 'ق ق ق 111');
  const log = prisma.db.accessLog.find(l => l.id === plate.logId);
  assert.deepEqual([log.action, log.method], ['ENTRY', 'QR_PLATE']);
  assert.equal(
    prisma.db.accessLog.filter(l => l.plateNumber === 'ق ق ق 111').length,
    1,
  );
});

test('email alerts: only the roles switched on, once per 10 minutes; the gate triggers them', async () => {
  reset();
  prisma.db.user.find(u => u.id === 'mgrA').email = 'mgr@a.test';
  prisma.db.user.find(u => u.id === 'supA').email = 'sup@a.test';
  const to = await alertService.notify('siteA', 'blockedPlate', {
    key: 'x',
    subject: 's',
    lines: ['l'],
  });
  assert.deepEqual(to.sort(), ['mgr@a.test', 'sup@a.test']);
  assert.deepEqual(
    await alertService.notify('siteA', 'blockedPlate', {
      key: 'x',
      subject: 's',
      lines: [],
    }),
    [],
    'quiet for 10 minutes',
  );
  const later = Date.now() + 11 * 60 * 1000;
  assert.equal(
    (
      await alertService.notify(
        'siteA',
        'blockedPlate',
        { key: 'x', subject: 's', lines: [] },
        later,
      )
    ).length,
    2,
  );
  assert.deepEqual(
    await alertService.notify('siteA', 'approvalRequest', {
      key: 'y',
      subject: 's',
      lines: [],
    }),
    ['mgr@a.test'],
  );

  const sent = [];
  const real = alertService.notify;
  alertService.notify = (...a) => sent.push(a);
  try {
    prisma.db.vehicle.find(v => v.id === 'carA').isBlocked = true;
    await anprService.detectPlate({ plate: 'ا ب ج 1234', gate: 'GA1' });
    assert.equal(sent[0][1], 'blockedPlate');
  } finally {
    alertService.notify = real;
  }
});

test('invite email: a new tenant account gets one, a known person does not', async () => {
  reset();
  calls.invites.length = 0;
  prisma.db.unit.push({
    id: 'uA2',
    siteId: 'siteA',
    code: 'A-2',
    type: 'Villa',
    ownerId: 'ownerA',
  });
  const t = await tenancyService.addTenant(
    mgrA(),
    {
      unitId: 'uA',
      firstName: 'Tarek',
      lastName: 'Nabil',
      phone: '01111111111',
      email: 'tarek@x.test',
    },
    reqFor(mgrA()),
  );
  assert.equal(t.invited, true);
  assert.equal(calls.invites.length, 1);
  prisma.db.user.push({
    id: 'known',
    firstName: 'B',
    lastName: 'Known',
    phone: '01234500000',
    isActive: true,
  });
  const known = prisma.db.user.find(u => u.id === 'known');
  const k = await tenancyService.addTenant(
    mgrA(),
    { unitId: 'uA2', firstName: 'B', lastName: 'Owner', phone: known.phone },
    reqFor(mgrA()),
  );
  assert.equal(k.invited, false);
  assert.equal(calls.invites.length, 1);
});
