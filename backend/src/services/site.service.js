const prisma = require('../config/prisma');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const userService = require('./user.service');
const unitService = require('./unit.service');
const { isValidSubdomain } = require('../utils/host');
const {
  SITE_ROLES,
  COMPOUND_ROLE_INPUTS,
  normalizeSiteRole,
} = require('../constants/roles');

const NOT_FOUND = 'There is no site found with that ID.';
const SUBDOMAIN_RULE =
  'Subdomain must be 3 to 30 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen, and not a reserved name (admin, www, api...).';

const siteInclude = {
  _count: { select: { gates: true, memberships: true, vehicles: true } },
};

const accessibleWhere = async ctx => {
  if (ctx.user.allSites) return {};
  const rows = await prisma.adminSiteAccess.findMany({
    where: { userId: ctx.user.id },
  });
  return { id: { in: rows.map(r => r.siteId) } };
};

const findSiteOrThrow = async (ctx, id, include) => {
  const where = { ...(await accessibleWhere(ctx)) };
  const site = await prisma.site.findFirst({
    where: { AND: [{ id }, where, { status: { not: 'DELETED' } }] },
    include,
  });
  if (!site) throw new ApiError(404, NOT_FOUND);
  return site;
};

const normalizeSubdomain = value =>
  String(value ?? '')
    .trim()
    .toLowerCase();

const assertSubdomainFree = async (subdomain, excludeId = null) => {
  const existing = await prisma.site.findUnique({ where: { subdomain } });
  if (existing && existing.id !== excludeId) {
    throw new ApiError(409, 'This subdomain is already in use.');
  }
};

const present = site => {
  const { _count, ...rest } = site;
  return _count
    ? {
        ...rest,
        counts: {
          gates: _count.gates,
          members: _count.memberships,
          vehicles: _count.vehicles,
        },
      }
    : rest;
};

const withSite = (req, ctx, site) => {
  const copy = Object.create(req);
  copy.ctx = { ...ctx, site };
  return copy;
};

exports.getSites = async (
  ctx,
  { page = 1, limit = 20, includeArchived = false } = {},
) => {
  const hidden = includeArchived ? ['DELETED'] : ['DELETED', 'ARCHIVED'];
  const where = { ...(await accessibleWhere(ctx)), status: { notIn: hidden } };
  const skip = (page - 1) * limit;
  const [sites, total] = await Promise.all([
    prisma.site.findMany({
      where,
      skip,
      take: +limit,
      orderBy: { createdAt: 'desc' },
      include: siteInclude,
    }),
    prisma.site.count({ where }),
  ]);
  const ids = sites.map(s => s.id);
  const freshSince = new Date(
    Date.now() - (config.deviceOfflineMinutes ?? 5) * 60_000,
  );
  const inSites = { siteId: { in: ids } };
  const [
    activeGates,
    lastReads,
    cameras,
    liveCameras,
    openErrors,
    machines,
    gates,
  ] = await Promise.all([
    prisma.gate.groupBy({
      by: ['siteId'],
      where: { siteId: { in: ids }, isActive: true },
      _count: { _all: true },
    }),
    prisma.accessLog.groupBy({
      by: ['siteId'],
      where: { siteId: { in: ids } },
      _max: { createdAt: true },
    }),
    prisma.camera.groupBy({
      by: ['siteId'],
      where: inSites,
      _count: { _all: true },
    }),
    prisma.camera.groupBy({
      by: ['siteId'],
      where: { ...inSites, streaming: true, reportedAt: { gte: freshSince } },
      _count: { _all: true },
    }),
    prisma.systemError.findMany({ where: { ...inSites, resolvedAt: null } }),
    prisma.machine.findMany({ where: inSites }),
    prisma.gate.findMany({ where: inSites }),
  ]);
  const active = new Map(activeGates.map(g => [g.siteId, g._count._all]));
  const last = new Map(lastReads.map(l => [l.siteId, l._max.createdAt]));
  const counts = rows => new Map(rows.map(r => [r.siteId, r._count._all]));
  const [camTotal, camLive] = [counts(cameras), counts(liveCameras)];
  const offline = machines.filter(m =>
    !m.isActive ? false : !m.lastSeenAt || m.lastSeenAt < freshSince,
  );
  const siteName = id => sites.find(x => x.id === id)?.name;
  const gateName = id => gates.find(g => g.id === id)?.gateName;
  const problems = [
    ...offline.map(m => ({
      level: 'CRITICAL',
      kind: 'DEVICE_OFFLINE',
      siteId: m.siteId,
      siteName: siteName(m.siteId),
      where: m.name,
      since: m.lastSeenAt,
    })),
    ...openErrors.map(e => ({
      level: e.level,
      kind: e.kind,
      siteId: e.siteId,
      siteName: siteName(e.siteId),
      where:
        gateName(e.gateId) ??
        machines.find(m => m.id === e.machineId)?.name ??
        null,
      message: e.message,
      since: e.firstSeenAt,
    })),
  ].sort((a, b) =>
    a.level !== b.level
      ? a.level === 'CRITICAL'
        ? -1
        : 1
      : new Date(a.since) - new Date(b.since),
  );
  const perSite = (list, id) => list.filter(x => x.siteId === id).length;
  const offlineIds = new Set(offline.map(m => m.id));
  const gatesOnline = id => {
    const linked = gates.filter(g => g.siteId === id && g.machineId);
    if (!linked.length) return null;
    return linked.filter(g => g.isActive && !offlineIds.has(g.machineId))
      .length;
  };
  const oldestVersion = id =>
    machines
      .filter(m => m.siteId === id && m.version)
      .map(m => m.version)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0] ??
    null;
  return {
    sites: sites.map(site => ({
      ...present(site),
      health: {
        gatesActive: active.get(site.id) ?? 0,
        gatesOnline: gatesOnline(site.id),
        gatesTotal: site._count.gates,
        lastPlateAt: last.get(site.id) ?? null,
        camerasOnline: camLive.get(site.id) ?? 0,
        camerasTotal: camTotal.get(site.id) ?? 0,
        version: oldestVersion(site.id),
        openErrors: perSite(openErrors, site.id),
        machinesTotal: perSite(machines, site.id),
        machinesOffline: perSite(offline, site.id),
      },
    })),
    problems,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

exports.getSiteById = async (ctx, id) =>
  present(await findSiteOrThrow(ctx, id, siteInclude));

exports.createSite = async (ctx, { name, subdomain, manager }, req) => {
  const sub = normalizeSubdomain(subdomain);
  if (!isValidSubdomain(sub)) throw new ApiError(400, SUBDOMAIN_RULE);
  const siteName = String(name ?? '').trim();
  if (siteName.length < 2)
    throw new ApiError(400, 'The site name is too short.');

  await assertSubdomainFree(sub);
  if (manager) await userService.checkUniqueFields(manager);

  let site;
  try {
    site = await prisma.site.create({
      data: { name: siteName, subdomain: sub },
    });
  } catch (err) {
    if (err?.code === 'P2002')
      throw new ApiError(409, 'This subdomain is already in use.');
    throw err;
  }

  let createdManager = null;
  let inviteSent = null;
  if (manager) {
    try {
      const created = await userService.createUser(
        { ...ctx, site },
        { ...manager, role: SITE_ROLES.MANAGER },
        withSite(req, ctx, site),
      );
      createdManager = created.user;
      inviteSent = created.inviteSent;
    } catch (err) {
      await prisma.site.delete({ where: { id: site.id } });
      throw err;
    }
  }

  await auditService.log({
    userId: ctx.user.id,
    action: 'SITE_CREATE',
    entity: 'Site',
    entityId: site.id,
    details: {
      name: site.name,
      subdomain: site.subdomain,
      managerId: createdManager?.id ?? null,
    },
    siteId: site.id,
    req,
  });

  return { site: present(site), manager: createdManager, inviteSent };
};

exports.updateSite = async (ctx, id, body, req) => {
  const site = await findSiteOrThrow(ctx, id);
  const data = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2) throw new ApiError(400, 'The site name is too short.');
    data.name = name;
  }
  if (body.subdomain !== undefined) {
    const sub = normalizeSubdomain(body.subdomain);
    if (!isValidSubdomain(sub)) throw new ApiError(400, SUBDOMAIN_RULE);
    await assertSubdomainFree(sub, id);
    data.subdomain = sub;
  }
  if (body.status !== undefined) {
    if (!['ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(body.status))
      throw new ApiError(400, 'Invalid status.');
    data.status = body.status;
  }
  if (!Object.keys(data).length) throw new ApiError(400, 'Nothing to update.');

  let updated;
  try {
    updated = await prisma.site.update({ where: { id }, data });
  } catch (err) {
    if (err?.code === 'P2002')
      throw new ApiError(409, 'This subdomain is already in use.');
    throw err;
  }

  await auditService.log({
    userId: ctx.user.id,
    action:
      data.status && data.status !== site.status
        ? `SITE_${data.status}`
        : 'SITE_UPDATE',
    entity: 'Site',
    entityId: id,
    details: {
      before: {
        name: site.name,
        subdomain: site.subdomain,
        status: site.status,
      },
      changes: data,
    },
    siteId: id,
    req,
  });
  return present(updated);
};

exports.linkMember = async (
  ctx,
  siteId,
  { identifier, role: inputRole, unitCode, maxVehicles },
  req,
) => {
  const site = await findSiteOrThrow(ctx, siteId);
  const role = normalizeSiteRole(inputRole);
  if (
    !COMPOUND_ROLE_INPUTS.includes(role) ||
    ![SITE_ROLES.MANAGER, SITE_ROLES.SUPERVISOR, SITE_ROLES.OWNER].includes(
      role,
    )
  ) {
    throw new ApiError(400, 'Invalid role.');
  }
  if (role === SITE_ROLES.OWNER && !String(unitCode ?? '').trim()) {
    throw new ApiError(400, 'An owner needs a unit code.');
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { username: identifier },
        { phone: identifier },
        { email: identifier },
      ],
    },
  });
  if (!user)
    throw new ApiError(
      404,
      'No account found with that username, phone or email.',
    );
  if (user.adminLevel)
    throw new ApiError(
      400,
      'Elhelb team members cannot be added to a compound.',
    );

  const existing = await prisma.membership.findFirst({
    where: { userId: user.id, siteId },
  });
  if (existing)
    throw new ApiError(409, 'This person already belongs to this compound.');

  const membership = await prisma.membership.create({
    data: {
      userId: user.id,
      siteId,
      role,
      maxVehicles: maxVehicles ?? null,
    },
  });
  if (role === SITE_ROLES.OWNER) {
    await unitService.syncOwnerUnit(siteId, user.id, unitCode);
  }

  await auditService.log({
    userId: ctx.user.id,
    action: 'MEMBER_LINK',
    entity: 'User',
    entityId: user.id,
    details: { role, siteName: site.name },
    siteId,
    req,
  });

  return {
    membershipId: membership.id,
    userId: user.id,
    siteId,
    role,
    unitCode: role === SITE_ROLES.OWNER ? String(unitCode).trim() : null,
    maxVehicles: membership.maxVehicles,
  };
};

exports.getMachines = async (ctx, id) => {
  const site = await findSiteOrThrow(ctx, id);
  const machines = await prisma.machine.findMany({
    where: { siteId: site.id },
  });
  return machines.map(
    ({ id: machineId, name, deviceType, isActive, lastSeenAt, version }) => ({
      id: machineId,
      name,
      deviceType,
      isActive,
      lastSeenAt,
      version,
    }),
  );
};

exports.removeSite = async (ctx, id, { mode, confirmName }, req) => {
  const site = await findSiteOrThrow(ctx, id);
  if (mode === 'archive')
    return {
      site: await exports.updateSite(ctx, id, { status: 'ARCHIVED' }, req),
    };
  if (mode !== 'delete') throw new ApiError(400, 'Choose archive or delete.');
  if (String(confirmName ?? '').trim() !== site.name) {
    throw new ApiError(400, 'Type the exact site name to delete it.');
  }

  const where = { siteId: id };
  const removed = await prisma.$transaction(
    async tx => {
      const members = await tx.membership.findMany({ where });
      const counts = {
        visitorPasses: (await tx.visitorPass.deleteMany({ where })).count,
        roleRights: (await tx.siteRoleRights.deleteMany({ where })).count,
        settings: (await tx.siteSettings.deleteMany({ where })).count,
        imports: (await tx.importBatch.deleteMany({ where })).count,
        accessLogs: (await tx.accessLog.deleteMany({ where })).count,
        systemErrors: (await tx.systemError.deleteMany({ where })).count,
        cameras: (await tx.camera.deleteMany({ where })).count,
        machineCommands: (await tx.machineCommand.deleteMany({ where })).count,
        machines: (await tx.machine.deleteMany({ where })).count,
        vehicles: (await tx.vehicle.deleteMany({ where })).count,
        gates: (await tx.gate.deleteMany({ where })).count,
        memberships: (await tx.membership.deleteMany({ where })).count,
        customRoles: (await tx.siteCustomRole.deleteMany({ where })).count,
        bannedPlates: (await tx.bannedPlate.deleteMany({ where })).count,
        requests: (await tx.ownerRequest.deleteMany({ where })).count,
        household: (await tx.householdMember.deleteMany({ where })).count,
        tenancies: (await tx.tenancy.deleteMany({ where })).count,
        units: (await tx.unit.deleteMany({ where })).count,
      };
      await tx.adminSiteAccess.deleteMany({ where });
      const userIds = [...new Set(members.map(m => m.userId))];
      const stillMember = await tx.membership.findMany({
        where: { userId: { in: userIds } },
      });
      const orphans = userIds.filter(
        u => !stillMember.some(m => m.userId === u),
      );
      counts.accounts = (
        await tx.user.deleteMany({
          where: { id: { in: orphans }, adminLevel: null },
        })
      ).count;
      await tx.site.update({
        where: { id },
        data: { status: 'DELETED', subdomain: `deleted-${id.slice(0, 8)}` },
      });
      return counts;
    },
    { timeout: 60000, maxWait: 10000 },
  );

  await auditService.log({
    userId: ctx.user.id,
    action: 'SITE_DELETED',
    entity: 'Site',
    entityId: id,
    details: { name: site.name, subdomain: site.subdomain, removed },
    siteId: id,
    req,
  });
  return { removed };
};

exports.visibleSites = async ctx =>
  prisma.site.findMany({
    where: {
      ...(await accessibleWhere(ctx)),
      status: { notIn: ['ARCHIVED', 'DELETED'] },
    },
  });
