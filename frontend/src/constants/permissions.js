import { ROLES } from './roles';

export const PERMISSIONS = Object.freeze({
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

const RESIDENTS = [ROLES.OWNER, ROLES.TENANT];
const STAFF_UNDER_MANAGER = [ROLES.OFFICE, ROLES.SUPERVISOR, ROLES.GUARD];
const ELHELB_ASSIGNS = [...RESIDENTS, ROLES.MANAGER, ...STAFF_UNDER_MANAGER];
const ASSIGNABLE_ROLES = {
  [ROLES.MANAGER]: [...RESIDENTS, ...STAFF_UNDER_MANAGER],
  [ROLES.OFFICE]: [...RESIDENTS, ROLES.GUARD],
  [ROLES.ELHELB_ENGINEER]: ELHELB_ASSIGNS,
  [ROLES.ELHELB_OWNER]: ELHELB_ASSIGNS,
};

export const getAssignableRoles = actorRole => ASSIGNABLE_ROLES[actorRole] ?? [];

export const canManageUser = (actorRole, targetRole) =>
  getAssignableRoles(actorRole).includes(targetRole);

export const canDisableOrDeleteUser = canManageUser;
