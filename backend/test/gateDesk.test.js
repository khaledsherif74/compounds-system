const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
} = require('../src/constants/permissions');

const { prisma, calls } = setup();
const gateDesk = require('../src/services/gateDesk.service');
const anprService = require('../src/services/anpr.service');
const settingsService = require('../src/services/settings.service');

const PLATE = 'ا ب ج 1234';
const detect = async payload => {
  const r = await anprService.detectPlate(payload);
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  if (log) log.createdAt = new Date();
  return r;
};
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  calls.shelly.length = 0;
  seedWorld(prisma);
  prisma.db.user.push({
    id: 'g1',
    firstName: 'Guard',
    lastName: 'One',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'mg1',
    userId: 'g1',
    siteId: 'siteA',
    role: 'GUARD',
    isActive: true,
  });
};
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const guard = () => ctxFor(prisma, 'g1', 'siteA');
const sup = () => ctxFor(prisma, 'supA', 'siteA');
const rule = otherwise =>
  settingsService.saveSection(
    mgrA(),
    'gateRules',
    {
      rules: [
        {
          id: 'r1',
          gateId: 'gateA',
          direction: 'IN',
          days: 'ALL',
          from: '00:00',
          to: '00:00',
          who: 'EMPLOYEES',
          otherwise,
        },
      ],
      holidaysAsFriday: true,
      supervisorApprovesFromPhone: true,
    },
    {},
  );

test('who may use the Gate desk', () => {
  for (const r of ['GUARD', 'SUPERVISOR', 'OFFICE', 'MANAGER']) {
    assert.ok(
      hasPermission(r, P.GATE_DESK_VIEW) &&
        hasPermission(r, P.GATES_OPEN) &&
        hasPermission(r, P.PLATES_SEARCH),
      r,
    );
  }
  assert.equal(hasPermission('GUARD', P.PLATES_BAN), false);
  assert.equal(hasPermission('SUPERVISOR', P.PLATES_BAN), true);
  assert.equal(hasPermission('OWNER', P.GATE_DESK_VIEW), false);
  assert.equal(hasPermission('ELHELB_SUPPORT', P.GATES_OPEN), false);
});

test('a car the gate rule sends to the guard waits; Approve opens the gate once and turns it into an entry', async () => {
  reset();
  await rule('GUARD_APPROVAL');
  const r = await detect({ plate: PLATE, gate: 'GA1' });
  assert.deepEqual(
    [r.action, r.waiting, calls.shelly.length],
    ['denied', true, 0],
  );
  const waiting = await gateDesk.waiting(guard());
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].needsApproval, 'GUARD');
  assert.equal(
    (await gateDesk.waiting(ctxFor(prisma, 'mgrB', 'siteB'))).length,
    0,
    'other compound sees nothing',
  );

  const out = await gateDesk.decide(
    guard(),
    r.logId,
    { approve: true },
    reqFor(guard()),
  );
  assert.equal(out.gateOpened, true);
  assert.deepEqual(calls.shelly, [['RA-IN', 0]]);
  const log = prisma.db.accessLog.find(l => l.id === r.logId);
  assert.deepEqual(
    [log.action, log.decision, log.decidedById],
    ['ENTRY', 'APPROVED', 'g1'],
  );
  assert.equal((await gateDesk.waiting(guard())).length, 0);
  await assert.rejects(
    gateDesk.decide(guard(), r.logId, { approve: false }, {}),
    err(409),
  );
  assert.ok(prisma.db.auditLog.some(l => l.action === 'GATE_CAR_APPROVED'));
});

test('deny keeps the gate shut; after 2 minutes it is too late; another compound 404', async () => {
  reset();
  await rule('GUARD_DECIDES');
  const a = await detect({ plate: PLATE, gate: 'GA1' });
  await gateDesk.decide(
    guard(),
    a.logId,
    { approve: false, reason: 'Not expected' },
    {},
  );
  const log = prisma.db.accessLog.find(l => l.id === a.logId);
  assert.deepEqual(
    [log.action, log.decision, log.reason, calls.shelly.length],
    ['DENIED', 'DENIED', 'Not expected', 0],
  );

  const b = await detect({ plate: PLATE, gate: 'GA1' });
  prisma.db.accessLog.find(l => l.id === b.logId).createdAt = new Date(
    Date.now() - 3 * 60 * 1000,
  );
  await assert.rejects(
    gateDesk.decide(guard(), b.logId, { approve: true }, {}),
    err(409),
  );
  await assert.rejects(
    gateDesk.decide(
      ctxFor(prisma, 'mgrB', 'siteB'),
      b.logId,
      { approve: true },
      {},
    ),
    err(404),
  );
});

test('"needs supervisor approval": a guard cannot approve, a supervisor can', async () => {
  reset();
  await rule('SUPERVISOR_APPROVAL');
  const r = await detect({ plate: PLATE, gate: 'GA1' });
  await assert.rejects(
    gateDesk.decide(guard(), r.logId, { approve: true }, {}),
    err(403),
  );
  assert.equal(
    (await gateDesk.decide(sup(), r.logId, { approve: true }, {})).gateOpened,
    true,
  );
});

test('open by hand: pulses the relay, logged as MANUAL with the reason; switched-off gate 409; other compound 404', async () => {
  reset();
  const out = await gateDesk.openByHand(
    guard(),
    { gateId: 'gateA', direction: 'OUT', reason: 'Ambulance', plate: '' },
    reqFor(guard()),
  );
  assert.equal(out.gateOpened, true);
  assert.deepEqual(calls.shelly, [['RA-OUT', 1]]);
  const log = prisma.db.accessLog.find(l => l.id === out.logId);
  assert.deepEqual(
    [log.method, log.action, log.reason],
    ['MANUAL', 'EXIT', 'Opened by hand: Ambulance'],
  );
  assert.equal(
    prisma.db.auditLog.find(l => l.action === 'GATE_OPENED_BY_HAND').reason,
    'Ambulance',
  );
  await assert.rejects(
    gateDesk.openByHand(
      guard(),
      { gateId: 'gateB', direction: 'IN', reason: 'x y z' },
      {},
    ),
    err(404),
  );
  prisma.db.gate.find(g => g.id === 'gateA').isActive = false;
  await assert.rejects(
    gateDesk.openByHand(
      guard(),
      { gateId: 'gateA', direction: 'IN', reason: 'x y z' },
      {},
    ),
    err(409),
  );
});

test('banned plate: refused even when registered; search shows it; unban; per compound', async () => {
  reset();
  const row = await gateDesk.ban(
    sup(),
    { plateLetters: 'ا ب ج', plateNumbers: '١٢٣٤', reason: 'Fake papers' },
    reqFor(sup()),
  );
  await assert.rejects(
    gateDesk.ban(
      sup(),
      { plateLetters: 'اب ج', plateNumbers: '1234', reason: 'again' },
      {},
    ),
    err(409),
  );
  const r = await detect({ plate: PLATE, gate: 'GA1' });
  assert.deepEqual(
    [r.action, r.reason, calls.shelly.length],
    ['denied', 'This plate is banned in this compound.', 0],
  );
  assert.equal(
    (await anprService.detectPlate({ plate: 'د ه و 5678', gate: 'GB1' }))
      .action,
    'entry_allowed',
    'compound B unaffected',
  );

  const found = await gateDesk.searchPlate(guard(), '1234');
  assert.equal(found.cars[0].id, 'carA');
  assert.equal(found.banned.length, 1);
  await assert.rejects(gateDesk.searchPlate(guard(), '--'), err(400));
  await assert.rejects(
    gateDesk.unban(ctxFor(prisma, 'mgrB', 'siteB'), row.id, {}),
    err(404),
  );
  await gateDesk.unban(sup(), row.id, {});
  assert.equal(
    (await detect({ plate: PLATE, gate: 'GA1' })).action,
    'entry_allowed',
  );
  assert.ok(
    ['PLATE_BANNED', 'PLATE_UNBANNED'].every(a =>
      prisma.db.auditLog.some(l => l.action === a),
    ),
  );
});
