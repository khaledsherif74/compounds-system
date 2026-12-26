const { SITE_ROLES, ELHELB_ROLES } = require('./roles');

const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: 'dashboard:view',
  PROFILE_VIEW: 'profile:view',
  USERS_VIEW: 'users:view',
  USERS_MANAGE: 'users:manage',
  VEHICLES_VIEW: 'vehicles:view',
  VEHICLES_CREATE: 'vehicles:create',
  VEHICLES_CREATE_EMPLOYEE: 'vehicles:create-employee',
  VEHICLES_UPDATE: 'vehicles:update',
  VEHICLES_REVIEW: 'vehicles:review',
  VEHICLES_DELETE: 'vehicles:delete',
  GATES_VIEW: 'gates:view',
  GATES_TOGGLE: 'gates:toggle',
  GATES_MANAGE: 'gates:manage',
  GATES_DELETE: 'gates:delete',
  ACCESS_LOGS_VIEW: 'access-logs:view',
  ACCESS_LOGS_VIEW_OWN: 'access-logs:view-own',
  ACCESS_LOGS_CREATE: 'access-logs:create',
  AUDIT_LOGS_VIEW: 'audit-logs:view',
  UNITS_VIEW: 'units:view',
  UNITS_MANAGE: 'units:manage',
  VISITORS_VIEW: 'visitors:view',
  VISITORS_CREATE: 'visitors:create',
  ROLES_MANAGE: 'roles:manage',
  SETTINGS_VIEW: 'settings:view',
  SETTINGS_MANAGE: 'settings:manage',
  REPORTS_VIEW: 'reports:view',
  IMPORTS_MANAGE: 'imports:manage',
  GATE_DESK_VIEW: 'gate-desk:view',
  GATES_OPEN: 'gates:open',
  PLATES_SEARCH: 'plates:view',
  PLATES_BAN: 'plates:ban',
  HOUSEHOLD_MANAGE: 'household:manage',

  SITES_VIEW: 'sites:view',
  SITES_MANAGE: 'sites:manage',
  TEAM_MANAGE: 'team:manage',
  DEVICES_CONTROL: 'devices:control',
  GATE_LOGS_DELETE: 'gate-logs:delete',
  NEWS_MANAGE: 'news:manage',
  GATES_EMERGENCY: 'gates:emergency',
  LIGHTS_VIEW: 'lights:view',
  LIGHTS_CONTROL: 'lights:control',
  LIGHTS_MANAGE: 'lights:manage',
});

const P = PERMISSIONS;
const COMMON = [P.DASHBOARD_VIEW, P.PROFILE_VIEW];

const OWNER = [
  ...COMMON,
  P.VEHICLES_VIEW,
  P.VEHICLES_CREATE,
  P.ACCESS_LOGS_VIEW_OWN,
  P.VISITORS_CREATE,
];

const HOUSEHOLD = [...COMMON, P.VISITORS_CREATE];

const SUPERVISOR = [
  ...COMMON,
  P.GATES_EMERGENCY,
  P.LIGHTS_VIEW,
  P.LIGHTS_CONTROL,
  P.GATE_DESK_VIEW,
  P.GATES_OPEN,
  P.PLATES_SEARCH,
  P.PLATES_BAN,
  P.ACCESS_LOGS_VIEW,
  P.ACCESS_LOGS_CREATE,
  P.GATES_VIEW,
  P.VISITORS_VIEW,
];

const OFFICE = [
  ...COMMON,
  P.LIGHTS_VIEW,
  P.GATE_DESK_VIEW,
  P.GATES_OPEN,
  P.PLATES_SEARCH,
  P.UNITS_VIEW,
  P.UNITS_MANAGE,
  P.HOUSEHOLD_MANAGE,
  P.USERS_VIEW,
  P.USERS_MANAGE,
  P.VEHICLES_VIEW,
  P.VEHICLES_CREATE,
  P.VEHICLES_UPDATE,
  P.VEHICLES_CREATE_EMPLOYEE,
  P.VEHICLES_REVIEW,
  P.VISITORS_VIEW,
  P.VISITORS_CREATE,
  P.ACCESS_LOGS_VIEW,
  P.ACCESS_LOGS_CREATE,
  P.GATES_VIEW,
];

const GUARD = [
  ...COMMON,
  P.GATE_DESK_VIEW,
  P.GATES_OPEN,
  P.PLATES_SEARCH,
  P.ACCESS_LOGS_VIEW,
  P.ACCESS_LOGS_CREATE,
  P.GATES_VIEW,
  P.VISITORS_VIEW,
];

const MANAGER = [
  ...SUPERVISOR,
  P.UNITS_VIEW,
  P.UNITS_MANAGE,
  P.HOUSEHOLD_MANAGE,
  P.USERS_VIEW,
  P.USERS_MANAGE,
  P.VEHICLES_VIEW,
  P.VEHICLES_CREATE,
  P.VEHICLES_CREATE_EMPLOYEE,
  P.VEHICLES_REVIEW,
  P.VEHICLES_DELETE,
  P.VEHICLES_UPDATE,
  P.AUDIT_LOGS_VIEW,
  P.GATES_TOGGLE,
  P.VISITORS_CREATE,
  P.ROLES_MANAGE,
  P.SETTINGS_VIEW,
  P.SETTINGS_MANAGE,
  P.REPORTS_VIEW,
  P.IMPORTS_MANAGE,
];

const ELHELB_ENGINEER = [
  ...MANAGER,
  P.NEWS_MANAGE,
  P.LIGHTS_MANAGE,
  P.GATES_MANAGE,
  P.SITES_VIEW,
  P.DEVICES_CONTROL,
];

const ELHELB_OWNER = [
  ...ELHELB_ENGINEER,
  P.SITES_MANAGE,
  P.TEAM_MANAGE,
  P.GATE_LOGS_DELETE,
  P.GATES_DELETE,
];

const ELHELB_SUPPORT = [
  ...COMMON,
  P.LIGHTS_VIEW,
  P.USERS_VIEW,
  P.VEHICLES_VIEW,
  P.GATES_VIEW,
  P.ACCESS_LOGS_VIEW,
  P.AUDIT_LOGS_VIEW,
  P.SITES_VIEW,
  P.UNITS_VIEW,
  P.VISITORS_VIEW,
  P.SETTINGS_VIEW,
  P.REPORTS_VIEW,
  P.GATE_DESK_VIEW,
  P.PLATES_SEARCH,
];

const ROLE_PERMISSIONS = Object.freeze({
  [SITE_ROLES.OWNER]: Object.freeze([
    ...new Set([...OWNER, P.HOUSEHOLD_MANAGE]),
  ]),
  [SITE_ROLES.TENANT]: Object.freeze([...new Set(OWNER)]),
  [SITE_ROLES.HOUSEHOLD]: Object.freeze([...new Set(HOUSEHOLD)]),
  [SITE_ROLES.SUPERVISOR]: Object.freeze([...new Set(SUPERVISOR)]),
  [SITE_ROLES.OFFICE]: Object.freeze([...new Set(OFFICE)]),
  [SITE_ROLES.GUARD]: Object.freeze([...new Set(GUARD)]),
  [SITE_ROLES.MANAGER]: Object.freeze([...new Set(MANAGER)]),
  [ELHELB_ROLES.ENGINEER]: Object.freeze([...new Set(ELHELB_ENGINEER)]),
  [ELHELB_ROLES.OWNER]: Object.freeze([...new Set(ELHELB_OWNER)]),
  [ELHELB_ROLES.SUPPORT]: Object.freeze([...new Set(ELHELB_SUPPORT)]),
});

const permissionsFor = role => ROLE_PERMISSIONS[role] ?? [];

const ADMIN_GRANTABLE = Object.freeze(
  ROLE_PERMISSIONS[ELHELB_ROLES.OWNER].filter(p => !COMMON.includes(p)),
);
const adminPermissionsFor = (role, custom) =>
  role !== ELHELB_ROLES.OWNER && Array.isArray(custom)
    ? [...COMMON, ...ADMIN_GRANTABLE.filter(p => custom.includes(p))]
    : [...permissionsFor(role)];

const hasPermission = (role, permission) =>
  permissionsFor(role).includes(permission);

const STAFF_BELOW_MANAGER = [
  SITE_ROLES.OFFICE,
  SITE_ROLES.SUPERVISOR,
  SITE_ROLES.GUARD,
];
const RESIDENTS = [SITE_ROLES.OWNER, SITE_ROLES.TENANT];
const ELHELB_ASSIGNS = [
  ...RESIDENTS,
  SITE_ROLES.MANAGER,
  ...STAFF_BELOW_MANAGER,
];
const ASSIGNABLE_ROLES = Object.freeze({
  [SITE_ROLES.MANAGER]: [...RESIDENTS, ...STAFF_BELOW_MANAGER],
  [SITE_ROLES.OFFICE]: [...RESIDENTS, SITE_ROLES.GUARD],
  [ELHELB_ROLES.ENGINEER]: ELHELB_ASSIGNS,
  [ELHELB_ROLES.OWNER]: ELHELB_ASSIGNS,
});

const getAssignableRoles = actorRole => ASSIGNABLE_ROLES[actorRole] ?? [];

const canManageMember = (actorRole, targetRole) =>
  getAssignableRoles(actorRole).includes(targetRole);

module.exports = {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  permissionsFor,
  hasPermission,
  ADMIN_GRANTABLE,
  adminPermissionsFor,
  ASSIGNABLE_ROLES,
  getAssignableRoles,
  canManageMember,
};
