const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld } = require('../test-support/world');

const { prisma } = setup();
const { unitCodesOf } = require('../src/services/unit.service');

test('unit codes come from the units table: owned units, then the active rented unit; this compound only', async () => {
  seedWorld(prisma);
  prisma.db.unit.push(
    { id: 'u1', siteId: 'siteA', code: 'B-2', ownerId: 'ownerA' },
    { id: 'u2', siteId: 'siteA', code: 'A-1', ownerId: 'ownerA' },
    { id: 'u3', siteId: 'siteB', code: 'Z-9', ownerId: 'ownerA' },
    { id: 'u4', siteId: 'siteA', code: 'R-5', ownerId: null },
  );
  prisma.db.tenancy.push(
    { id: 't1', siteId: 'siteA', unitId: 'u4', tenantId: 'ownerBoth', status: 'ACTIVE' },
    { id: 't2', siteId: 'siteA', unitId: 'u1', tenantId: 'ownerB', status: 'PENDING' },
  );
  const codes = await unitCodesOf('siteA', ['ownerA', 'ownerBoth', 'ownerB', null]);
  assert.equal(codes.get('ownerA'), 'A-1, B-2');
  assert.equal(codes.get('ownerBoth'), 'R-5');
  assert.equal(codes.get('ownerB'), undefined, 'a waiting tenancy gives no unit');
  assert.equal((await unitCodesOf('siteB', ['ownerA'])).get('ownerA'), 'Z-9');
  assert.equal((await unitCodesOf(null, ['ownerA'])).size, 0);
});
