const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');

const normalizeIp = ip => {
  if (!ip) return null;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
};

const buildDetails = (details, req) => {
  const base =
    details && typeof details === 'object' && !Array.isArray(details)
      ? details
      : details == null
        ? {}
        : { value: details };

  if (!req) return base;

  return {
    ...base,
    request: {
      method: req.method,
      path: req.originalUrl?.split('?')[0] || req.path || null,
    },
  };
};

const siteIdFrom = (siteId, req) =>
  siteId ?? req?.ctx?.site?.id ?? req?.tenant?.site?.id ?? null;

const cleanReason = reason => {
  if (typeof reason !== 'string') return null;
  const trimmed = reason.trim();
  return trimmed || null;
};

exports.log = async ({
  userId,
  action,
  entity,
  entityId,
  details,
  req,
  siteId,
  role,
  reason,
}) => {
  try {
    await prisma.auditLog.create({
      data: {
        siteId: siteIdFrom(siteId, req),
        userId: userId || null,
        role: role ?? req?.ctx?.role ?? null,
        reason: cleanReason(reason),
        action,
        entity: entity || null,
        entityId: entityId || null,
        details: buildDetails(details, req),
        ip: normalizeIp(req?.ip || req?.socket?.remoteAddress),
        userAgent:
          req?.get?.('user-agent') || req?.headers?.['user-agent'] || null,
      },
    });
  } catch (err) {
    console.error('Audit log failed:', err);
  }
};

const TARGETS = {
  Vehicle: ['vehicle', v => `${v.plateLetters} ${v.plateNumbers}`],
  Gate: ['gate', g => g.gateName],
  User: ['user', u => `${u.firstName} ${u.lastName}`],
  Unit: ['unit', u => u.code],
  VisitorPass: ['visitorPass', p => p.visitorName],
  Tenancy: ['tenancy', t => t.unit?.code ?? null],
  SiteCustomRole: ['siteCustomRole', c => c.name],
  Light: ['light', l => l.name],
};

const withTargets = async logs => {
  const names = {};
  for (const [entity, [model, label]] of Object.entries(TARGETS)) {
    const ids = [
      ...new Set(
        logs
          .filter(l => l.entity === entity && l.entityId)
          .map(l => l.entityId),
      ),
    ];
    if (!ids.length) continue;
    const rows = await prisma[model].findMany({
      where: { id: { in: ids } },
      ...(model === 'tenancy' ? { include: { unit: true } } : {}),
    });
    for (const r of rows) names[`${entity}:${r.id}`] = label(r);
  }
  return logs.map(l => ({
    ...l,
    target: names[`${l.entity}:${l.entityId}`] ?? null,
  }));
};

const adminScope = async ctx => {
  if (ctx.user?.allSites) return {};
  const rows = await prisma.adminSiteAccess.findMany({
    where: { userId: ctx.user.id },
  });
  return { siteId: { in: rows.map(r => r.siteId) } };
};

exports.getLogs = async (ctx, filter, page = 1, limit = 20) => {
  if (!ctx?.site && !ctx?.isSystemAdmin) {
    throw new ApiError(400, 'This action needs a compound.');
  }
  const where = ctx.site
    ? { ...filter, siteId: ctx.site.id }
    : { ...filter, ...(await adminScope(ctx)) };
  const skip = (page - 1) * limit;
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: +limit,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            adminLevel: true,
          },
        },
        site: { select: { name: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return {
    logs: await withTargets(logs),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};
