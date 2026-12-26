import { canDisableOrDeleteUser, canManageUser, getAssignableRoles } from './permissions';
import { ROLES } from './roles';

describe('getAssignableRoles (mirrors backend ceiling rule)', () => {
  it('lets a manager assign residents and the staff under him (design screen 15)', () => {
    expect(getAssignableRoles(ROLES.MANAGER)).toEqual([
      ROLES.OWNER,
      ROLES.TENANT,
      ROLES.OFFICE,
      ROLES.SUPERVISOR,
      ROLES.GUARD,
    ]);
    expect(getAssignableRoles(ROLES.OFFICE)).toEqual([ROLES.OWNER, ROLES.TENANT, ROLES.GUARD]);
  });

  it('lets Elhelb owner and engineer assign every compound role', () => {
    [ROLES.ELHELB_OWNER, ROLES.ELHELB_ENGINEER].forEach(role =>
      expect(getAssignableRoles(role)).toEqual([
        ROLES.OWNER,
        ROLES.TENANT,
        ROLES.MANAGER,
        ROLES.OFFICE,
        ROLES.SUPERVISOR,
        ROLES.GUARD,
      ]),
    );
  });

  it('gives nothing to support, owners, supervisors, unknown or old role names', () => {
    [ROLES.ELHELB_SUPPORT, ROLES.OWNER, ROLES.SUPERVISOR, null, 'ADMIN', 'ROLLER'].forEach(role =>
      expect(getAssignableRoles(role)).toEqual([]),
    );
  });
});

describe('canManageUser / canDisableOrDeleteUser', () => {
  it('a manager cannot touch another manager', () => {
    expect(canManageUser(ROLES.MANAGER, ROLES.OWNER)).toBe(true);
    expect(canManageUser(ROLES.MANAGER, ROLES.MANAGER)).toBe(false);
    expect(canDisableOrDeleteUser(ROLES.MANAGER, ROLES.MANAGER)).toBe(false);
  });

  it('Elhelb engineer can manage a manager; support cannot', () => {
    expect(canManageUser(ROLES.ELHELB_ENGINEER, ROLES.MANAGER)).toBe(true);
    expect(canManageUser(ROLES.ELHELB_SUPPORT, ROLES.OWNER)).toBe(false);
  });
});
