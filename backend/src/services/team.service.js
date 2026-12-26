const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const userService = require('./user.service');
const { hashPassword } = require('../utils/password');
const { sanitizeUser } = require('../utils/sanitize');
const { ELHELB_BY_LEVEL } = require('../constants/roles');
const {
  ADMIN_GRANTABLE,
  adminPermissionsFor,
} = require('../constants/permissions');

const LEVELS = Object.keys(ELHELB_BY_LEVEL);
const NOT_FOUND = 'There is no team member found with that ID.';
const include = { adminAccess: true };

const grantedFor = (level, custom) =>
  adminPermissionsFor(ELHELB_BY_LEVEL[level], custom).filter(p =>
    ADMIN_GRANTABLE.includes(p),
  );

const present = user => ({
  ...sanitizeUser(user),
  role: ELHELB_BY_LEVEL[user.adminLevel],
  effectiveRole: ELHELB_BY_LEVEL[user.adminLevel],
  siteIds: (user.adminAccess ?? []).map(a => a.siteId),
  permissions: grantedFor(user.adminLevel, user.adminPermissions),
  adminAccess: undefined,
});

const findMemberOrThrow = async id => {
  const user = await prisma.user.findFirst({
    where: { id, adminLevel: { not: null } },
    include,
  });
  if (!user) throw new ApiError(404, NOT_FOUND);
  return user;
};

const otherActiveOwners = id =>
  prisma.user.count({
    where: { adminLevel: 'OWNER', isActive: true, id: { not: id } },
  });

const resolveSites = async (level, allSitesInput, siteIdsInput) => {
  const allSites = level === 'OWNER' ? true : Boolean(allSitesInput);
  if (allSites) return { allSites: true, siteIds: [] };

  const siteIds = [...new Set(siteIdsInput ?? [])];
  if (!siteIds.length) {
    throw new ApiError(
      400,
      'Choose at least one compound, or give access to all compounds.',
    );
  }
  const found = await prisma.site.findMany({ where: { id: { in: siteIds } } });
  if (found.length !== siteIds.length)
    throw new ApiError(400, 'One of the chosen compounds does not exist.');
  return { allSites: false, siteIds };
};

const assertLevel = level => {
  if (!LEVELS.includes(level))
    throw new ApiError(400, 'Invalid level. Use OWNER, ENGINEER or SUPPORT.');
};

exports.getTeam = async (ctx, { page = 1, limit = 20 } = {}) => {
  const where = { adminLevel: { not: null } };
  const skip = (page - 1) * limit;
  const [members, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: +limit,
      orderBy: { createdAt: 'desc' },
      include,
    }),
    prisma.user.count({ where }),
  ]);
  return {
    members: members.map(present),
    grantable: ADMIN_GRANTABLE,
    levelPermissions: Object.fromEntries(
      LEVELS.map(l => [l, grantedFor(l)]),
    ),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

exports.getMember = async (ctx, id) => present(await findMemberOrThrow(id));

exports.createMember = async (ctx, body, req) => {
  const { firstName, lastName, username, phone, email, password, adminLevel } =
    body;
  assertLevel(adminLevel);
  const { allSites, siteIds } = await resolveSites(
    adminLevel,
    body.allSites,
    body.siteIds,
  );
  await userService.checkUniqueFields({ username, phone, email });

  const hashed = await hashPassword(password);
  const created = await prisma.$transaction(async tx => {
    const user = await tx.user.create({
      data: {
        firstName,
        lastName,
        username,
        phone,
        email: email || null,
        password: hashed,
        adminLevel,
        allSites,
        adminPermissions:
          adminLevel === 'OWNER' ? undefined : (body.adminPermissions ?? undefined),
      },
    });
    if (siteIds.length) {
      await tx.adminSiteAccess.createMany({
        data: siteIds.map(siteId => ({ userId: user.id, siteId })),
      });
    }
    return user;
  });

  await auditService.log({
    userId: ctx.user.id,
    action: 'TEAM_CREATE',
    entity: 'User',
    entityId: created.id,
    details: { adminLevel, allSites, siteIds },
    req,
  });
  return present(await findMemberOrThrow(created.id));
};

exports.updateMember = async (ctx, id, body, req) => {
  const member = await findMemberOrThrow(id);

  const level = body.adminLevel ?? member.adminLevel;
  assertLevel(level);
  if (
    member.adminLevel === 'OWNER' &&
    level !== 'OWNER' &&
    (await otherActiveOwners(id)) < 1
  ) {
    throw new ApiError(409, 'There must always be at least one active Owner.');
  }

  const sitesTouched =
    body.allSites !== undefined ||
    body.siteIds !== undefined ||
    level !== member.adminLevel;
  let sites = null;
  if (sitesTouched) {
    sites = await resolveSites(
      level,
      body.allSites ?? member.allSites,
      body.siteIds ?? member.adminAccess.map(a => a.siteId),
    );
  }

  if (body.username || body.phone || body.email) {
    await userService.checkUniqueFields(
      {
        username: body.username ?? member.username,
        phone: body.phone ?? member.phone,
        email: body.email ?? member.email,
      },
      id,
    );
  }

  const data = {};
  for (const f of ['firstName', 'lastName', 'username', 'phone'])
    if (body[f] !== undefined) data[f] = body[f];
  if (body.email !== undefined) data.email = body.email || null;
  if (body.password) data.password = await hashPassword(body.password);
  if (level !== member.adminLevel) {
    data.adminLevel = level;
  }
  if (sites) data.allSites = sites.allSites;
  if (level === 'OWNER') data.adminPermissions = Prisma.DbNull;
  else if (body.adminPermissions !== undefined)
    data.adminPermissions = body.adminPermissions ?? Prisma.DbNull;

  await prisma.$transaction(async tx => {
    if (Object.keys(data).length) await tx.user.update({ where: { id }, data });
    if (sites) {
      await tx.adminSiteAccess.deleteMany({ where: { userId: id } });
      if (sites.siteIds.length) {
        await tx.adminSiteAccess.createMany({
          data: sites.siteIds.map(siteId => ({ userId: id, siteId })),
        });
      }
    }
  });

  const { password, ...safe } = body;
  await auditService.log({
    userId: ctx.user.id,
    action: 'TEAM_UPDATE',
    entity: 'User',
    entityId: id,
    details: safe,
    req,
  });
  return present(await findMemberOrThrow(id));
};

exports.setActive = async (ctx, id, isActive, req) => {
  const member = await findMemberOrThrow(id);
  if (!isActive) {
    if (id === ctx.user.id)
      throw new ApiError(403, "You can't switch yourself off.");
    if (member.adminLevel === 'OWNER')
      throw new ApiError(403, 'An Owner cannot be switched off.');
  }
  await prisma.user.update({ where: { id }, data: { isActive } });
  await auditService.log({
    userId: ctx.user.id,
    action: isActive ? 'TEAM_ENABLE' : 'TEAM_DISABLE',
    entity: 'User',
    entityId: id,
    req,
  });
  return present(await findMemberOrThrow(id));
};

exports.deleteMember = async (ctx, id, req) => {
  const member = await findMemberOrThrow(id);
  if (id === ctx.user.id) throw new ApiError(403, "You can't delete yourself.");
  if (member.adminLevel === 'OWNER')
    throw new ApiError(403, 'An Owner cannot be deleted.');
  await prisma.user.delete({ where: { id } });
  await auditService.log({
    userId: ctx.user.id,
    action: 'TEAM_DELETE',
    entity: 'User',
    entityId: id,
    req,
  });
};
