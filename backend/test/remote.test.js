const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');

const { prisma } = setup();
const remote = require('../src/services/remote.service');
const deviceService = require('../src/services/device.service');
const machineService = require('../src/services/machine.service');
const mailService = require('../src/services/mail.service');
const { permissionsFor } = require('../src/constants/permissions');

const err = code => e => e.statusCode === code;
const mails = [];
mailService.sendAlertEmail = async m => mails.push(m);
const elhelb = () => ctxFor(prisma, 'elhelbOwner', null);
const engineerB = () => ctxFor(prisma, 'elhelbEng', null);
const machineA = () => prisma.db.machine.find(m => m.id === 'piA');
const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  mails.length = 0;
  seedWorld(prisma);
  prisma.db.machine.push({ id: 'piA', siteId: 'siteA', name: 'Gate 1 Pi', isActive: true, keyHash: 'h', remoteAddress: null });
  prisma.db.user.push({ id: 'elhelbEng', firstName: 'Eng', lastName: 'B', username: 'eng', phone: '01000009999', adminLevel: 'ENGINEER', allSites: false, isActive: true, createdAt: new Date() });
  prisma.db.adminSiteAccess.push({ userId: 'elhelbEng', siteId: 'siteB' });
  prisma.db.user.find(u => u.id === 'mgrA').email = 'mgr@example.com';
};

test('rights: only Elhelb Owner / Engineer press the buttons; managers do not', () => {
  assert.ok(permissionsFor('ELHELB_ENGINEER').includes('devices:control'));
  assert.ok(!permissionsFor('MANAGER').includes('devices:control'));
  assert.ok(!permissionsFor('ELHELB_SUPPORT').includes('devices:control'));
});

test('command queue: panel queues, the heartbeat answer hands it out once, the machine reports the result', async () => {
  reset();
  const cmd = await remote.queueCommand(elhelb(), 'piA', { kind: 'REBOOT', reason: 'Camera frozen' }, reqFor(elhelb()));
  assert.equal(cmd.status, 'QUEUED');
  assert.ok(prisma.db.auditLog.some(a => a.action === 'MACHINE_COMMAND'));

  const beat = await deviceService.heartbeat(machineA(), {});
  assert.deepEqual(beat.commands, [{ id: cmd.id, kind: 'REBOOT', payload: null }]);
  assert.deepEqual((await deviceService.heartbeat(machineA(), {})).commands, [], 'handed out once');

  const otherMachine = { id: 'piOther', siteId: 'siteB' };
  await assert.rejects(remote.reportResult(otherMachine, cmd.id, { ok: true }), err(404), 'another machine cannot answer it');
  await remote.reportResult(machineA(), cmd.id, { ok: true, output: 'rebooting' });
  const row = prisma.db.machineCommand.find(c => c.id === cmd.id);
  assert.deepEqual([row.status, row.output], ['DONE', 'rebooting']);
  await assert.rejects(remote.reportResult(machineA(), cmd.id, { ok: false }), err(404), 'answered once');
});

test('test camera needs the stream; switched-off machine refuses; cancel only while waiting; engineer sees only own compounds', async () => {
  reset();
  await assert.rejects(remote.queueCommand(elhelb(), 'piA', { kind: 'TEST_CAMERA' }, {}), err(400));
  const tc = await remote.queueCommand(elhelb(), 'piA', { kind: 'TEST_CAMERA', payload: { streamUrl: 'rtsp://10.0.0.5/1' } }, {});
  await assert.rejects(remote.queueCommand(engineerB(), 'piA', { kind: 'REBOOT' }, {}), err(404), 'not one of his compounds');
  await remote.cancelCommand(elhelb(), 'piA', tc.id, {});
  assert.ok(!prisma.db.machineCommand.some(c => c.id === tc.id));
  const sent = await remote.queueCommand(elhelb(), 'piA', { kind: 'GET_LOGS' }, {});
  await deviceService.heartbeat(machineA(), {});
  await assert.rejects(remote.cancelCommand(elhelb(), 'piA', sent.id, {}), err(409), 'already picked up');
  machineA().isActive = false;
  await assert.rejects(remote.queueCommand(elhelb(), 'piA', { kind: 'REBOOT' }, {}), err(409));
});

test('update all: every switched-on machine this member may see', async () => {
  reset();
  prisma.db.machine.push(
    { id: 'piB', siteId: 'siteB', name: 'B Pi', isActive: true, keyHash: 'h2' },
    { id: 'piOff', siteId: 'siteA', name: 'Off Pi', isActive: false, keyHash: 'h3' },
  );
  assert.deepEqual(await remote.updateAll(elhelb(), { reason: 'v2.1' }, {}), { queued: 2 });
  prisma.db.machineCommand.length = 0;
  assert.deepEqual(await remote.updateAll(engineerB(), { reason: 'v2.1' }, {}), { queued: 1 });
  assert.equal(prisma.db.machineCommand[0].machineId, 'piB');
});

test('remote session: needs the Tailscale address; recorded with the reason; the compound manager is told', async () => {
  reset();
  await assert.rejects(remote.openSession(elhelb(), 'piA', { reason: 'Check logs' }, {}), err(409));
  await machineService.updateMachine(elhelb(), 'piA', { remoteAddress: 'elhelb@gate1-compound1' }, reqFor(elhelb()));
  const r = await remote.openSession(elhelb(), 'piA', { reason: 'Check logs' }, reqFor(elhelb()));
  assert.equal(r.command, 'tailscale ssh elhelb@gate1-compound1');
  assert.equal(mails[0].to, 'mgr@example.com');
  const list = await remote.sessions(elhelb(), 'piA');
  assert.equal(list[0].reason, 'Check logs');
  await assert.rejects(remote.openSession(engineerB(), 'piA', { reason: 'x x x' }, {}), err(404));
});
