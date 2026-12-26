const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const { PERMISSIONS: P } = require('../src/constants/permissions');

const { prisma } = setup();
const roleService = require('../src/services/role.service');
const restrict = require('../src/middlewares/restrict.middleware');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.user.push(
    { id: 'guard1', firstName: 'G', lastName: 'One', isActive: true },
    { id: 'lead1', firstName: 'L', lastName: 'One', isActive: true },
    { id: 'off1', firstName: 'O', lastName: 'One', isActive: true },
  );
  prisma.db.membership.push(
    {
      id: 'mg',
      userId: 'guard1',
      siteId: 'siteA',
      role: 'GUARD',
      isActive: true,
    },
    {
      id: 'ml',
      userId: 'lead1',
      siteId: 'siteA',
      role: 'GUARD',
      isActive: true,
    },
    {
      id: 'mo',
      userId: 'off1',
      siteId: 'siteA',
      role: 'OFFICE',
      isActive: true,
    },
  );
};
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const runRestrict = (ctx, body) =>
  new Promise(resolve =>
    restrict.restrictAssignableRoleOnCreate({ ctx, body }, {}, e =>
      resolve(e ?? null),
    ),
  );

test('custom role: manager adds "Gate Lead" copied from Security Guard; same rights until edited', async () => {
  reset();
  const c = await roleService.createCustom(
    mgrA(),
    { name: ' Gate Lead ', baseRole: 'GUARD' },
    reqFor(mgrA()),
  );
  assert.equal(c.name, 'Gate Lead');
  const { customRoles, roles } = await roleService.getRoles(mgrA());
  const lead = customRoles[0];
  const guard = roles.find(r => r.role === 'GUARD');
  assert.deepEqual(
    [lead.role, lead.baseRole, lead.isDefault, lead.canEdit],
    [`custom:${c.id}`, 'GUARD', true, true],
  );
  assert.deepEqual(lead.permissions.sort(), guard.permissions.sort());
  assert.ok(
    prisma.db.auditLog.some(
      l => l.action === 'CUSTOM_ROLE_CREATED' && l.siteId === 'siteA',
    ),
  );

  await assert.rejects(
    roleService.createCustom(
      mgrA(),
      { name: 'gate lead', baseRole: 'OFFICE' },
      {},
    ),
    err(409),
  );
  await assert.rejects(
    roleService.createCustom(mgrA(), { name: 'Boss', baseRole: 'MANAGER' }, {}),
    err(400),
  );
  await assert.rejects(
    roleService.createCustom(
      ctxFor(prisma, 'supA', 'siteA'),
      { name: 'X', baseRole: 'GUARD' },
      {},
    ),
    err(403),
  );
});

test('custom role rights: only its members get them, capped by the manager role; reset goes back to the base', async () => {
  reset();
  const c = await roleService.createCustom(
    mgrA(),
    { name: 'Gate Lead', baseRole: 'GUARD' },
    {},
  );
  prisma.db.membership.find(m => m.id === 'ml').customRoleId = c.id;
  const key = `custom:${c.id}`;
  const guardRights = ctxFor(prisma, 'guard1', 'siteA').permissions;
  await roleService.saveRights(
    mgrA(),
    key,
    {
      permissions: [
        ...guardRights.filter(
          p =>
            p.startsWith('access-logs') ||
            p.startsWith('gate') ||
            p.startsWith('plates') ||
            p.startsWith('visitors') ||
            p === P.DASHBOARD_VIEW,
        ),
        P.VEHICLES_VIEW,
      ],
      scopes: { accessLogs: 'ALL' },
    },
    reqFor(mgrA()),
  );
  const lead = ctxFor(prisma, 'lead1', 'siteA');
  assert.ok(lead.permissions.includes(P.VEHICLES_VIEW));
  assert.equal(lead.scopes.accessLogs, 'ALL');
  assert.equal(lead.customRole.name, 'Gate Lead');
  assert.ok(
    !ctxFor(prisma, 'guard1', 'siteA').permissions.includes(P.VEHICLES_VIEW),
    'plain guards unchanged',
  );

  const elhelb = ctxFor(prisma, 'elhelbOwner', 'siteA');
  const mgrRights = (await roleService.getRoles(elhelb)).roles.find(
    r => r.role === 'MANAGER',
  ).permissions;
  await roleService.saveRights(
    elhelb,
    'MANAGER',
    { permissions: mgrRights.filter(p => !p.startsWith('vehicles')) },
    {},
  );
  assert.ok(
    !ctxFor(prisma, 'lead1', 'siteA').permissions.includes(P.VEHICLES_VIEW),
  );
  await roleService.resetRights(elhelb, 'MANAGER', {});

  await roleService.resetRights(mgrA(), key, {});
  assert.deepEqual(
    ctxFor(prisma, 'lead1', 'siteA').permissions.sort(),
    ctxFor(prisma, 'guard1', 'siteA').permissions.sort(),
  );
  assert.equal(
    (await roleService.getRoles(mgrA())).roles.find(r => r.role === 'GUARD')
      .people,
    1,
    'custom members are not counted as plain guards',
  );
});

test('creating a user with a custom role: it must fit the chosen role and stay under the creator', async () => {
  reset();
  const c = await roleService.createCustom(
    mgrA(),
    { name: 'Gate Lead', baseRole: 'GUARD' },
    {},
  );
  assert.equal(
    await runRestrict(mgrA(), { role: 'GUARD', customRoleId: c.id }),
    null,
  );
  assert.equal(
    (await runRestrict(mgrA(), { role: 'SUPERVISOR', customRoleId: c.id }))
      ?.statusCode,
    400,
  );
  await roleService.saveRights(
    mgrA(),
    `custom:${c.id}`,
    { permissions: [P.DASHBOARD_VIEW, P.VEHICLES_VIEW, P.VEHICLES_DELETE] },
    {},
  );
  const office = ctxFor(prisma, 'off1', 'siteA');
  assert.ok(!office.permissions.includes(P.VEHICLES_DELETE));
  assert.equal(
    (await runRestrict(office, { role: 'GUARD', customRoleId: c.id }))
      ?.statusCode,
    403,
  );
  assert.equal(await runRestrict(office, { role: 'GUARD' }), null);
  const b = await roleService.createCustom(
    ctxFor(prisma, 'mgrB', 'siteB'),
    { name: 'B Lead', baseRole: 'GUARD' },
    {},
  );
  assert.equal(
    (await runRestrict(mgrA(), { role: 'GUARD', customRoleId: b.id }))
      ?.statusCode,
    400,
  );
});

test('delete: refused while people have it; other compound 404; audited', async () => {
  reset();
  const c = await roleService.createCustom(
    mgrA(),
    { name: 'Gate Lead', baseRole: 'GUARD' },
    {},
  );
  prisma.db.membership.find(m => m.id === 'ml').customRoleId = c.id;
  await assert.rejects(roleService.deleteCustom(mgrA(), c.id, {}), err(409));
  await assert.rejects(
    roleService.deleteCustom(ctxFor(prisma, 'mgrB', 'siteB'), c.id, {}),
    err(404),
  );
  prisma.db.membership.find(m => m.id === 'ml').customRoleId = null;
  await roleService.deleteCustom(mgrA(), c.id, reqFor(mgrA()));
  assert.equal(prisma.db.siteCustomRole.length, 0);
  assert.ok(prisma.db.auditLog.some(l => l.action === 'CUSTOM_ROLE_DELETED'));
});
