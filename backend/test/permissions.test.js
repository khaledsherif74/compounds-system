const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PERMISSIONS: P,
  ROLE_PERMISSIONS,
  permissionsFor,
  hasPermission,
  getAssignableRoles,
  canManageMember,
} = require('../src/constants/permissions');
const {
  normalizeSiteRole,
  SITE_ROLES,
  ELHELB_ROLES,
} = require('../src/constants/roles');

const covers = (mine, p) =>
  mine.has(p) || (p.endsWith('-own') && mine.has(p.replace(/-own$/, '')));

const ELHELB_ONLY = [
  P.GATES_MANAGE,
  P.GATES_DELETE,
  P.SITES_MANAGE,
  P.TEAM_MANAGE,
  P.DEVICES_CONTROL,
  P.GATE_LOGS_DELETE,
  P.SITES_VIEW,
];

test('compound manager has NO Elhelb-only permission', () => {
  for (const p of ELHELB_ONLY) {
    assert.equal(hasPermission(SITE_ROLES.MANAGER, p), false, p);
  }
});

test('manager can switch a gate off/on but not add/edit/delete gates', () => {
  assert.equal(hasPermission(SITE_ROLES.MANAGER, P.GATES_TOGGLE), true);
  assert.equal(hasPermission(SITE_ROLES.MANAGER, P.GATES_MANAGE), false);
});

test('supervisor and owner hold nothing the manager lacks (they sit under him)', () => {
  const manager = new Set(permissionsFor(SITE_ROLES.MANAGER));
  for (const role of [SITE_ROLES.SUPERVISOR]) {
    for (const p of permissionsFor(role))
      assert.ok(manager.has(p), `${role} ${p}`);
  }
  for (const p of permissionsFor(SITE_ROLES.OWNER))
    assert.ok(covers(manager, p), p);
});

test('Elhelb levels: owner > engineer > support', () => {
  const owner = new Set(permissionsFor(ELHELB_ROLES.OWNER));
  const engineer = new Set(permissionsFor(ELHELB_ROLES.ENGINEER));
  const support = permissionsFor(ELHELB_ROLES.SUPPORT);
  for (const p of engineer) assert.ok(owner.has(p), `owner lacks ${p}`);
  assert.equal(engineer.has(P.TEAM_MANAGE), false);
  assert.equal(engineer.has(P.SITES_MANAGE), false);
  assert.equal(engineer.has(P.GATE_LOGS_DELETE), false);
  assert.equal(engineer.has(P.GATES_MANAGE), true);
  assert.equal(engineer.has(P.GATES_DELETE), false);
  assert.equal(owner.has(P.GATES_DELETE), true);
  assert.equal(owner.has(P.TEAM_MANAGE), true);
  assert.ok(support.length > 0);
});

test('Elhelb support is read-only', () => {
  for (const p of permissionsFor(ELHELB_ROLES.SUPPORT)) {
    assert.match(p, /:(view|view-own)$/, `${p} is not a read permission`);
  }
});

test('ceiling rule: nobody can assign a role that has more rights than they have', () => {
  for (const actor of Object.keys(ROLE_PERMISSIONS)) {
    const mine = new Set(permissionsFor(actor));
    for (const target of getAssignableRoles(actor)) {
      for (const p of permissionsFor(target)) {
        assert.ok(
          covers(mine, p),
          `${actor} can assign ${target} which holds ${p}`,
        );
      }
    }
  }
});

test('manager can create owner/tenant and the staff under him (design screen 15), not another manager', () => {
  assert.deepEqual(getAssignableRoles(SITE_ROLES.MANAGER).sort(), [
    'GUARD',
    'OFFICE',
    'OWNER',
    'SUPERVISOR',
    'TENANT',
  ]);
  assert.equal(canManageMember(SITE_ROLES.MANAGER, 'MANAGER'), false);
  assert.equal(canManageMember(SITE_ROLES.MANAGER, 'OWNER'), true);
});

test('owner, supervisor and Elhelb support cannot assign anything', () => {
  for (const r of [
    SITE_ROLES.OWNER,
    SITE_ROLES.SUPERVISOR,
    ELHELB_ROLES.SUPPORT,
  ]) {
    assert.deepEqual(getAssignableRoles(r), []);
  }
});

test('unknown role has no permissions', () => {
  assert.deepEqual(permissionsFor('NOPE'), []);
  assert.equal(hasPermission(undefined, P.DASHBOARD_VIEW), false);
});

test('old manager name is still accepted as input', () => {
  assert.equal(normalizeSiteRole('ROLLER'), 'MANAGER');
  assert.equal(normalizeSiteRole('OWNER'), 'OWNER');
});
