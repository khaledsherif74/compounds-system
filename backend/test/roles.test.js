const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, seedWorld, ctxFor, reqFor } = require('../test-support/world');
const {
  hasPermission,
  PERMISSIONS: P,
  getAssignableRoles,
} = require('../src/constants/permissions');
const { effectiveRights, EDITABLE } = require('../src/constants/roleRights');

const { prisma } = setup();
const roleService = require('../src/services/role.service');
const accessLogService = require('../src/services/accessLog.service');
const visitorService = require('../src/services/visitor.service');
const restrict = require('../src/middlewares/restrict.middleware');

const reset = () => {
  for (const k of Object.keys(prisma.db)) prisma.db[k].length = 0;
  seedWorld(prisma);
  prisma.db.user.push(
    { id: 'offA', firstName: 'Office', lastName: 'A', isActive: true },
    { id: 'guardA', firstName: 'Guard', lastName: 'A', isActive: true },
  );
  prisma.db.membership.push(
    {
      id: 'm-offA',
      userId: 'offA',
      siteId: 'siteA',
      role: 'OFFICE',
      isActive: true,
    },
    {
      id: 'm-guardA',
      userId: 'guardA',
      siteId: 'siteA',
      role: 'GUARD',
      isActive: true,
    },
  );
};
const err = code => e => e.statusCode === code;
const mgrA = () => ctxFor(prisma, 'mgrA', 'siteA');
const rightsOf = (userId, siteId = 'siteA') =>
  ctxFor(prisma, userId, siteId).permissions;
const day = 86400000;

test('new staff roles: office and guard defaults sit under the manager; creation follows the design table', () => {
  for (const role of ['OFFICE', 'SUPERVISOR', 'GUARD']) {
    assert.equal(hasPermission(role, P.ROLES_MANAGE), false, role);
  }
  assert.equal(hasPermission('MANAGER', P.ROLES_MANAGE), true);
  assert.equal(hasPermission('GUARD', P.ACCESS_LOGS_VIEW), true);
  assert.equal(hasPermission('GUARD', P.USERS_VIEW), false);
  assert.deepEqual(
    getAssignableRoles('OFFICE').filter(r =>
      ['MANAGER', 'OFFICE', 'SUPERVISOR', 'GUARD'].includes(r),
    ),
    ['GUARD'],
  );
  assert.deepEqual(getAssignableRoles('SUPERVISOR'), []);
  assert.ok(
    getAssignableRoles('MANAGER').includes('OFFICE') &&
      !getAssignableRoles('MANAGER').includes('MANAGER'),
  );
  assert.ok(getAssignableRoles('ELHELB_ENGINEER').includes('MANAGER'));
});

test('manager edits the guard role: rights change for every guard of that compound only', async () => {
  reset();
  assert.ok(rightsOf('guardA').includes(P.ACCESS_LOGS_CREATE));
  const ctx = mgrA();
  const perms = rightsOf('guardA').filter(
    p => EDITABLE.includes(p) && p !== P.ACCESS_LOGS_CREATE,
  );
  await roleService.saveRights(
    ctx,
    'GUARD',
    { permissions: [...perms, P.VEHICLES_VIEW], menuHidden: [], scopes: {} },
    reqFor(ctx),
  );
  assert.equal(rightsOf('guardA').includes(P.ACCESS_LOGS_CREATE), false);
  assert.equal(rightsOf('guardA').includes(P.VEHICLES_VIEW), true);
  assert.equal(rightsOf('guardA').includes(P.PROFILE_VIEW), true);
  const row = prisma.db.auditLog.find(a => a.action === 'ROLE_RIGHTS_CHANGED');
  assert.ok(row && row.details?.role === 'GUARD');
  prisma.db.user.push({
    id: 'guardB',
    firstName: 'G',
    lastName: 'B',
    isActive: true,
  });
  prisma.db.membership.push({
    id: 'm-gB',
    userId: 'guardB',
    siteId: 'siteB',
    role: 'GUARD',
    isActive: true,
  });
  assert.equal(
    rightsOf('guardB', 'siteB').includes(P.ACCESS_LOGS_CREATE),
    true,
  );

  await roleService.resetRights(ctx, 'GUARD', reqFor(ctx));
  assert.equal(rightsOf('guardA').includes(P.ACCESS_LOGS_CREATE), true);
});

test('ceiling: a role never gives a right it does not have; only roles under yours; manager role by Elhelb only', async () => {
  reset();
  const ctx = mgrA();
  const body = extra => ({
    permissions: [P.DASHBOARD_VIEW, ...extra],
    menuHidden: [],
    scopes: {},
  });
  await assert.rejects(
    roleService.saveRights(ctx, 'GUARD', body([P.GATES_MANAGE]), reqFor(ctx)),
    err(400),
  );
  await assert.rejects(
    roleService.saveRights(ctx, 'MANAGER', body([]), reqFor(ctx)),
    err(403),
  );
  const office = ctxFor(prisma, 'offA', 'siteA');
  await assert.rejects(
    roleService.saveRights(office, 'GUARD', body([]), reqFor(office)),
    err(403),
  );
  const guardSaved = rightsOf('guardA').filter(p => EDITABLE.includes(p));
  await roleService.saveRights(
    ctx,
    'GUARD',
    { permissions: guardSaved, menuHidden: [], scopes: {} },
    reqFor(ctx),
  );
  const elhelb = ctxFor(prisma, 'elhelbOwner', 'siteA');
  const mgrRights = rightsOf('mgrA').filter(
    p =>
      EDITABLE.includes(p) && p !== P.VISITORS_VIEW && p !== P.VISITORS_CREATE,
  );
  await roleService.saveRights(
    elhelb,
    'MANAGER',
    { permissions: mgrRights, menuHidden: [], scopes: {} },
    reqFor(elhelb),
  );
  assert.equal(rightsOf('mgrA').includes(P.VISITORS_VIEW), false);
  assert.equal(rightsOf('guardA').includes(P.VISITORS_VIEW), false);
  await assert.rejects(
    roleService.saveRights(
      mgrA(),
      'GUARD',
      body([P.VISITORS_VIEW]),
      reqFor(ctx),
    ),
    err(403),
  );
  await assert.rejects(
    roleService.saveRights(
      ctxFor(prisma, 'elhelbSupport', 'siteA'),
      'GUARD',
      body([]),
      reqFor(ctx),
    ),
    err(403),
  );
});

test('add / edit / delete need "see"; show icon needs "see"', async () => {
  reset();
  const ctx = mgrA();
  await assert.rejects(
    roleService.saveRights(
      ctx,
      'GUARD',
      { permissions: [P.ACCESS_LOGS_CREATE], menuHidden: [], scopes: {} },
      reqFor(ctx),
    ),
    err(400),
  );
  const saved = await roleService.saveRights(
    ctx,
    'GUARD',
    { permissions: [P.DASHBOARD_VIEW], menuHidden: [], scopes: {} },
    reqFor(ctx),
  );
  assert.ok(saved.menuHidden.includes('accessLogs'));
});

test('data scope "Today only": a guard sees only today\'s gate events and visitor passes', async () => {
  reset();
  const old = new Date(Date.now() - 3 * day);
  prisma.db.accessLog.push({
    id: 'old',
    siteId: 'siteA',
    plateNumber: 'x',
    action: 'DENIED',
    direction: 'GATE_IN',
    createdAt: old,
  });
  const guard = () => ctxFor(prisma, 'guardA', 'siteA');
  assert.equal(guard().scopes.accessLogs, 'TODAY');
  const { logs } = await accessLogService.getAccessLogs(guard(), {}, 1, 100);
  assert.equal(
    logs.some(l => l.id === 'old'),
    false,
  );
  await assert.rejects(accessLogService.getAccessLog(guard(), 'old'), err(404));
  const asked = await accessLogService.getAccessLogs(
    guard(),
    { createdAt: { gte: new Date(0) } },
    1,
    100,
  );
  assert.equal(
    asked.logs.some(l => l.id === 'old'),
    false,
  );
  assert.ok(
    (await accessLogService.getAccessLogs(mgrA(), {}, 1, 100)).logs.some(
      l => l.id === 'old',
    ),
  );
  await assert.rejects(
    visitorService.getPasses(guard(), { day: '2000-01-01' }),
    err(403),
  );
});

test('creating an account: the new role may not hold a right the creator lacks (after edits too)', async () => {
  reset();

  const ctx = mgrA();
  const officeCtx = ctxFor(prisma, 'offA', 'siteA');
  const officeHas = new Set(officeCtx.permissions);
  const extra = rightsOf('mgrA').find(
    p => EDITABLE.includes(p) && !officeHas.has(p),
  );
  assert.ok(extra, 'the manager has an editable right the office lacks');
  const guardRights = rightsOf('guardA').filter(p => EDITABLE.includes(p));
  const seeOf = require('../src/constants/roleRights').seeFor(extra);
  await roleService.saveRights(
    ctx,
    'GUARD',
    {
      permissions: [...new Set([...guardRights, ...seeOf, extra])],
      menuHidden: [],
      scopes: {},
    },
    reqFor(ctx),
  );
  let status = null;
  await restrict.restrictAssignableRoleOnCreate(
    { ctx: officeCtx, body: { role: 'GUARD' } },
    {},
    e => {
      status = e?.statusCode ?? 'ok';
    },
  );
  assert.equal(status, 403);
  status = null;
  await restrict.restrictAssignableRoleOnCreate(
    { ctx: mgrA(), body: { role: 'GUARD' } },
    {},
    e => {
      status = e?.statusCode ?? 'ok';
    },
  );
  assert.equal(status, 'ok');
});

test('roles list: ranks, who may edit, people count, catalog', async () => {
  reset();
  const { roles, features } = await roleService.getRoles(mgrA());
  assert.deepEqual(
    roles.map(r => r.role),
    ['MANAGER', 'OFFICE', 'SUPERVISOR', 'GUARD'],
  );
  assert.equal(roles.find(r => r.role === 'MANAGER').canEdit, false);
  assert.equal(roles.find(r => r.role === 'GUARD').canEdit, true);
  assert.equal(roles.find(r => r.role === 'GUARD').people, 1);
  assert.ok(features.find(f => f.key === 'accessLogs').scope);
  const elhelb = await roleService.getRoles(
    ctxFor(prisma, 'elhelbOwner', 'siteA'),
  );
  assert.equal(elhelb.roles.find(r => r.role === 'MANAGER').canEdit, true);
});

test('effectiveRights is pure: no row = defaults', () => {
  const r = effectiveRights('GUARD', {});
  assert.ok(r.permissions.includes(P.GATES_VIEW));
  assert.equal(r.scopes.accessLogs, 'TODAY');
  assert.deepEqual(effectiveRights('OWNER', {}).scopes, {});
});

test('users list "staff": management, office and security only (no owners / tenants)', async () => {
  reset();
  const userService = require('../src/services/user.service');
  const { users } = await userService.getUsers(mgrA(), {
    staff: true,
    page: 1,
    limit: 100,
  });
  const roles = new Set(users.map(u => u.role));
  assert.ok(roles.has('GUARD') && roles.has('MANAGER'));
  assert.equal(roles.has('OWNER'), false);
});
