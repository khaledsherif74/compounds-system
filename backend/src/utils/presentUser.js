const { sanitizeUser } = require('./sanitize');

const presentUser = (user, ctx, unitCode = null) => ({
  ...sanitizeUser(user),
  role: ctx.role,
  effectiveRole: ctx.role,
  customRoleName: ctx.customRole?.name ?? null,
  unitCode,
  maxVehicles: ctx.membership?.maxVehicles ?? null,
  adminLevel: user.adminLevel ?? null,
  isSystemAdmin: ctx.isSystemAdmin,
  site: ctx.site
    ? { id: ctx.site.id, name: ctx.site.name, subdomain: ctx.site.subdomain }
    : null,
  permissions: ctx.permissions,
  scopes: ctx.scopes ?? {},
  menuHidden: ctx.menuHidden ?? [],
  viewOnly: Boolean(ctx.readOnly),
});

module.exports = { presentUser };
