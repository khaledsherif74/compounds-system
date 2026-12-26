const { PERMISSIONS: P, permissionsFor } = require('./permissions');
const { SITE_ROLES } = require('./roles');

const FEATURES = Object.freeze([
  { key: 'dashboard', see: [P.DASHBOARD_VIEW] },
  {
    key: 'cars',
    see: [P.VEHICLES_VIEW],
    edit: [P.VEHICLES_CREATE, P.VEHICLES_UPDATE, P.VEHICLES_CREATE_EMPLOYEE],
    approve: [P.VEHICLES_REVIEW, P.VEHICLES_DELETE],
  },
  { key: 'units', see: [P.UNITS_VIEW], edit: [P.UNITS_MANAGE] },
  { key: 'users', see: [P.USERS_VIEW], edit: [P.USERS_MANAGE] },
  {
    key: 'visitors',
    see: [P.VISITORS_VIEW],
    edit: [P.VISITORS_CREATE],
    scope: true,
  },
  {
    key: 'accessLogs',
    see: [P.ACCESS_LOGS_VIEW],
    edit: [P.ACCESS_LOGS_CREATE],
    scope: true,
  },
  { key: 'gates', see: [P.GATES_VIEW], edit: [P.GATES_TOGGLE] },
  { key: 'lights', see: [P.LIGHTS_VIEW], edit: [P.LIGHTS_CONTROL] },
  { key: 'siteRules', see: [P.SETTINGS_VIEW], edit: [P.SETTINGS_MANAGE] },
  { key: 'reports', see: [P.REPORTS_VIEW] },
  { key: 'openGate', see: [P.GATE_DESK_VIEW], edit: [P.GATES_OPEN] },
  { key: 'plateSearch', see: [P.PLATES_SEARCH], edit: [P.PLATES_BAN] },
]);

const EDITABLE = Object.freeze([
  ...new Set(
    FEATURES.flatMap(f => [...f.see, ...(f.edit ?? []), ...(f.approve ?? [])]),
  ),
]);
const SCOPES = Object.freeze(['ALL', 'TODAY']);

const STAFF_RANK = Object.freeze({
  [SITE_ROLES.MANAGER]: 2,
  [SITE_ROLES.OFFICE]: 3,
  [SITE_ROLES.SUPERVISOR]: 4,
  [SITE_ROLES.GUARD]: 5,
});
const STAFF_ROLES = Object.freeze(Object.keys(STAFF_RANK));

const DEFAULT_SCOPES = Object.freeze({
  [SITE_ROLES.GUARD]: { accessLogs: 'TODAY', visitors: 'TODAY' },
});

const featureOf = permission =>
  FEATURES.find(f =>
    [...f.see, ...(f.edit ?? []), ...(f.approve ?? [])].includes(permission),
  );
const seeFor = permission => featureOf(permission)?.see ?? [];

const effectiveRights = (role, rows = {}) => {
  const base = permissionsFor(role);
  const scopes = { ...(DEFAULT_SCOPES[role] ?? {}) };
  if (!STAFF_RANK[role])
    return { permissions: [...base], scopes: {}, menuHidden: [] };
  const row = rows[role];
  if (!row) {
    const cap =
      role === SITE_ROLES.MANAGER
        ? null
        : effectiveRights(SITE_ROLES.MANAGER, rows).permissions;
    const permissions = cap
      ? base.filter(p => !EDITABLE.includes(p) || cap.includes(p))
      : [...base];
    return { permissions, scopes, menuHidden: [] };
  }
  const cap =
    role === SITE_ROLES.MANAGER
      ? EDITABLE
      : effectiveRights(SITE_ROLES.MANAGER, rows).permissions;
  const chosen = (row.permissions ?? []).filter(
    p => EDITABLE.includes(p) && cap.includes(p),
  );
  return {
    permissions: [...base.filter(p => !EDITABLE.includes(p)), ...chosen],
    scopes: { ...scopes, ...(row.scopes ?? {}) },
    menuHidden: row.menuHidden ?? [],
  };
};

const memberRights = (role, rows = {}, custom = null) =>
  effectiveRights(
    role,
    custom?.permissions ? { ...rows, [role]: custom } : rows,
  );

module.exports = {
  memberRights,
  FEATURES,
  EDITABLE,
  SCOPES,
  STAFF_RANK,
  STAFF_ROLES,
  DEFAULT_SCOPES,
  effectiveRights,
  featureOf,
  seeFor,
};
