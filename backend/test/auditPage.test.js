const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor } = require('../test-support/world');

const { prisma } = setup();
const auditService = require('../src/services/audit.service');

test('audit log (screen 21): rows name what changed, only this compound', async () => {
  seedWorld(prisma);
  const row = (id, siteId, entity, entityId, action) => ({
    id,
    siteId,
    entity,
    entityId,
    action,
    userId: 'mgrA',
    createdAt: new Date(),
  });
  prisma.db.auditLog.push(
    row('a1', 'siteA', 'Vehicle', 'carA', 'VEHICLE_BLOCK'),
    row('a2', 'siteA', 'Gate', 'gateA', 'GATE_TOGGLED'),
    row('a3', 'siteA', 'Vehicle', 'gone', 'VEHICLE_DELETE'),
    row('b1', 'siteB', 'Vehicle', 'carB', 'VEHICLE_BLOCK'),
  );
  const { logs } = await auditService.getLogs(ctxFor(prisma, 'mgrA', 'siteA'), {}, 1, 500);
  const byId = Object.fromEntries(logs.map(l => [l.id, l.target]));
  assert.ok(logs.every(l => l.siteId === 'siteA'));
  assert.ok(!('b1' in byId));
  assert.equal(byId.a1, 'ا ب ج 1234');
  assert.equal(byId.a2, 'Main A');
  assert.equal(byId.a3, null);
});
