const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { requireSite } = require('../utils/scope');
const { PERMISSIONS } = require('../constants/permissions');
const {
  FEATURES,
  EDITABLE,
  SCOPES,
  STAFF_RANK,
  STAFF_ROLES,
  effectiveRights,
  memberRights,
} = require('../constants/roleRights');

const CUSTOM = /^custom:(.+)$/;
const CUSTOM_BASES = ['OFFICE', 'SUPERVISOR', 'GUARD'];
const MAX_CUSTOM = 20;

const ELHELB_RANK = 1;

const rowsOf = async siteId => {
  const rows = await prisma.siteRoleRights.findMany({ where: { siteId } });
  return Object.fromEntries(rows.map(r => [r.role, r]));
};

const canEdit = (ctx, role) => {
  if (!ctx.permissions.includes(PERMISSIONS.ROLES_MANAGE)) return false;
  const mine = ctx.isSystemAdmin ? ELHELB_RANK : STAFF_RANK[ctx.role];
  return Boolean(mine) && mine < STAFF_RANK[role];
};

const managedBy = role => (role === 'MANAGER' ? 'ELHELB' : 'MANAGER');

exports.getRoles = async ctx => {
  const siteId = requireSite(ctx);
  const [rows, staff, customs] = await Promise.all([
    rowsOf(siteId),
    prisma.membership.findMany({
      where: { siteId, role: { in: STAFF_ROLES } },
      select: { role: true, customRoleId: true },
    }),
    prisma.siteCustomRole.findMany({
      where: { siteId },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  return {
    features: FEATURES,
    scopes: SCOPES,
    myPermissions: ctx.permissions.filter(p => EDITABLE.includes(p)),
    roles: STAFF_ROLES.map(role => {
      const rights = effectiveRights(role, rows);
      return {
        role,
        rank: STAFF_RANK[role],
        managedBy: managedBy(role),
        canEdit: canEdit(ctx, role),
        isDefault: !rows[role],
        people: staff.filter(m => m.role === role && !m.customRoleId).length,
        permissions: rights.permissions.filter(p => EDITABLE.includes(p)),
        scopes: rights.scopes,
        menuHidden: rights.menuHidden,
        updatedAt: rows[role]?.updatedAt ?? null,
      };
    }),
    customRoles: customs.map(c => {
      const rights = memberRights(c.baseRole, rows, c);
      return {
        role: `custom:${c.id}`,
        id: c.id,
        name: c.name,
        baseRole: c.baseRole,
        rank: STAFF_RANK[c.baseRole],
        managedBy: managedBy(c.baseRole),
        canEdit: canEdit(ctx, c.baseRole),
        isDefault: !c.permissions,
        people: staff.filter(m => m.customRoleId === c.id).length,
        permissions: rights.permissions.filter(p => EDITABLE.includes(p)),
        scopes: rights.scopes,
        menuHidden: rights.menuHidden,
        updatedAt: c.updatedAt,
      };
    }),
  };
};

const customOrThrow = async (siteId, id) => {
  const c = await prisma.siteCustomRole.findFirst({ where: { id, siteId } });
  if (!c)
    throw new ApiError(404, 'There is no custom role found with that ID.');
  return c;
};

const targetOf = async (ctx, siteId, role) => {
  const id = CUSTOM.exec(role)?.[1];
  const custom = id ? await customOrThrow(siteId, id) : null;
  const base = custom ? custom.baseRole : role;
  checkTarget(ctx, base);
  return { base, custom };
};

const checkTarget = (ctx, role) => {
  if (!STAFF_RANK[role])
    throw new ApiError(404, 'There is no editable role with that name.');
  if (!canEdit(ctx, role))
    throw new ApiError(403, 'You can only edit roles under yours.');
};

exports.saveRights = async (
  ctx,
  role,
  { permissions = [], menuHidden = [], scopes = {} },
  req,
) => {
  const siteId = requireSite(ctx);
  const { base, custom } = await targetOf(ctx, siteId, role);
  const wanted = [...new Set(permissions)];
  const unknown = wanted.filter(p => !EDITABLE.includes(p));
  if (unknown.length)
    throw new ApiError(
      400,
      `These rights cannot be set here: ${unknown.join(', ')}.`,
    );
  const missing = wanted.filter(p => !ctx.permissions.includes(p));
  if (missing.length) {
    throw new ApiError(
      403,
      `You can't give a right you don't have: ${missing.join(', ')}.`,
    );
  }
  for (const f of FEATURES) {
    const extra = [...(f.edit ?? []), ...(f.approve ?? [])].some(p =>
      wanted.includes(p),
    );
    if (extra && !f.see.every(p => wanted.includes(p))) {
      throw new ApiError(
        400,
        `"${f.key}": add / edit / delete needs "See" too.`,
      );
    }
  }
  const cleanScopes = {};
  for (const f of FEATURES.filter(x => x.scope)) {
    const v = scopes[f.key];
    if (v !== undefined && !SCOPES.includes(v))
      throw new ApiError(400, `Unknown data scope "${v}".`);
    if (v) cleanScopes[f.key] = v;
  }
  const hidden = FEATURES.filter(
    f => menuHidden.includes(f.key) || !f.see.every(p => wanted.includes(p)),
  ).map(f => f.key);

  const rows = await rowsOf(siteId);
  const before = memberRights(base, rows, custom);
  const data = {
    permissions: wanted,
    menuHidden: hidden,
    scopes: cleanScopes,
    updatedById: ctx.user.id,
  };
  const row = custom
    ? await prisma.siteCustomRole.update({ where: { id: custom.id }, data })
    : await prisma.siteRoleRights.upsert({
        where: { siteId_role: { siteId, role } },
        create: { siteId, role, ...data },
        update: data,
      });
  await auditService.log({
    userId: ctx.user.id,
    action: 'ROLE_RIGHTS_CHANGED',
    entity: custom ? 'SiteCustomRole' : 'SiteRoleRights',
    entityId: custom ? custom.id : `${siteId}:${role}`,
    details: {
      role,
      added: wanted.filter(p => !before.permissions.includes(p)),
      removed: before.permissions.filter(
        p => EDITABLE.includes(p) && !wanted.includes(p),
      ),
      scopes: cleanScopes,
      menuHidden: hidden,
    },
    req,
  });
  return row;
};

exports.resetRights = async (ctx, role, req) => {
  const siteId = requireSite(ctx);
  const { custom } = await targetOf(ctx, siteId, role);
  if (custom) {
    await prisma.siteCustomRole.update({
      where: { id: custom.id },
      data: {
        permissions: null,
        menuHidden: null,
        scopes: null,
        updatedById: ctx.user.id,
      },
    });
  } else {
    await prisma.siteRoleRights.deleteMany({ where: { siteId, role } });
  }
  await auditService.log({
    userId: ctx.user.id,
    action: 'ROLE_RIGHTS_RESET',
    entity: custom ? 'SiteCustomRole' : 'SiteRoleRights',
    entityId: custom ? custom.id : `${siteId}:${role}`,
    details: { role },
    req,
  });
  return { role, isDefault: true };
};

exports.createCustom = async (ctx, { name, baseRole }, req) => {
  const siteId = requireSite(ctx);
  if (!CUSTOM_BASES.includes(baseRole)) {
    throw new ApiError(
      400,
      'A custom role can only copy Office Staff, Security Supervisor or Security Guard.',
    );
  }
  checkTarget(ctx, baseRole);
  const clean = name.trim();
  const existing = await prisma.siteCustomRole.findMany({ where: { siteId } });
  if (existing.length >= MAX_CUSTOM)
    throw new ApiError(409, `At most ${MAX_CUSTOM} custom roles per compound.`);
  if (existing.some(c => c.name.toLowerCase() === clean.toLowerCase())) {
    throw new ApiError(409, 'A custom role with this name already exists.');
  }
  const role = await prisma.siteCustomRole.create({
    data: { siteId, name: clean, baseRole, updatedById: ctx.user.id },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'CUSTOM_ROLE_CREATED',
    entity: 'SiteCustomRole',
    entityId: role.id,
    details: { name: clean, baseRole },
    req,
  });
  return role;
};

exports.deleteCustom = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const custom = await customOrThrow(siteId, id);
  checkTarget(ctx, custom.baseRole);
  const people = await prisma.membership.count({
    where: { siteId, customRoleId: id },
  });
  if (people) {
    throw new ApiError(
      409,
      `${people} people still have this role. Give them another role first.`,
    );
  }
  await prisma.siteCustomRole.delete({ where: { id } });
  await auditService.log({
    userId: ctx.user.id,
    action: 'CUSTOM_ROLE_DELETED',
    entity: 'SiteCustomRole',
    entityId: id,
    details: { name: custom.name, baseRole: custom.baseRole },
    req,
  });
};

exports.customOrThrow = customOrThrow;
