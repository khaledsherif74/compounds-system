export const ROLES = Object.freeze({
  OWNER: 'OWNER',
  TENANT: 'TENANT',
  SUPERVISOR: 'SUPERVISOR',
  MANAGER: 'MANAGER',
  OFFICE: 'OFFICE',
  GUARD: 'GUARD',
  HOUSEHOLD: 'HOUSEHOLD',
  ELHELB_OWNER: 'ELHELB_OWNER',
  ELHELB_ENGINEER: 'ELHELB_ENGINEER',
  ELHELB_SUPPORT: 'ELHELB_SUPPORT',
});

export const ALL_ROLES = Object.freeze(Object.values(ROLES));

export const SITE_ROLES = Object.freeze([
  ROLES.OWNER,
  ROLES.SUPERVISOR,
  ROLES.MANAGER,
  ROLES.OFFICE,
  ROLES.GUARD,
]);

export const STAFF_ROLES = Object.freeze([
  ROLES.MANAGER,
  ROLES.OFFICE,
  ROLES.SUPERVISOR,
  ROLES.GUARD,
]);

export const isResident = role => role === ROLES.OWNER || role === ROLES.TENANT;

export const isElhelbRole = role => typeof role === 'string' && role.startsWith('ELHELB_');
