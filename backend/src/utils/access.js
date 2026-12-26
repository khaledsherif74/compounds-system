const { ELHELB_BY_LEVEL } = require('../constants/roles');
const { permissionsFor, adminPermissionsFor } = require('../constants/permissions');
const { memberRights } = require('../constants/roleRights');

const deny = (status, message) => ({ ok: false, status, message });

const NO_ACCESS = "You don't have access to this compound.";

const resolveAccess = ({
  user,
  tenant,
  site,
  membership,
  adminAllowed,
  roleRights = {},
}) => {
  const kind = tenant?.kind || 'none';

  if (user.adminLevel) {
    const role = ELHELB_BY_LEVEL[user.adminLevel];
    if (!role) return deny(403, NO_ACCESS);
    if (kind === 'admin' || !site) {
      return build({
        user,
        site: null,
        membership: null,
        role,
        isSystemAdmin: true,
      });
    }
    if (!user.allSites && !adminAllowed) return deny(403, NO_ACCESS);
    return build({ user, site, membership: null, role, isSystemAdmin: true });
  }

  if (kind === 'admin') {
    return deny(403, 'This area is for the Elhelb team only.');
  }
  if (!site) return deny(400, 'Open your compound address to continue.');
  if (!membership || membership.isActive === false) {
    return deny(403, NO_ACCESS);
  }
  return build({
    user,
    site,
    membership,
    role: membership.role,
    isSystemAdmin: false,
    rights: memberRights(membership.role, roleRights, membership.customRole),
  });
};

const build = ({ user, site, membership, role, isSystemAdmin, rights }) => ({
  ok: true,
  ctx: {
    user,
    site,
    membership,
    adminLevel: user.adminLevel ?? null,
    isSystemAdmin,
    role,
    permissions: rights
      ? rights.permissions
      : isSystemAdmin
        ? adminPermissionsFor(role, user.adminPermissions)
        : [...permissionsFor(role)],
    scopes: rights?.scopes ?? {},
    menuHidden: rights?.menuHidden ?? [],
    customRole: membership?.customRole
      ? { id: membership.customRole.id, name: membership.customRole.name }
      : null,
  },
});

const createAccessResolver =
  ({ findMembership, hasAdminAccess, findOnlySite, findRoleRights }) =>
  async (user, tenant) => {
    const kind = tenant?.kind || 'none';
    let site = null;
    if (kind === 'site') site = tenant.site;
    else if (kind === 'none') site = await findOnlySite();

    let membership = null;
    let adminAllowed = false;
    let roleRights = {};
    if (site) {
      if (user.adminLevel) {
        adminAllowed =
          user.allSites || (await hasAdminAccess(user.id, site.id));
      } else {
        membership = await findMembership(user.id, site.id);
        if (membership && findRoleRights)
          roleRights = await findRoleRights(site.id);
      }
    }
    return resolveAccess({
      user,
      tenant,
      site,
      membership,
      adminAllowed,
      roleRights,
    });
  };

module.exports = { resolveAccess, createAccessResolver };
