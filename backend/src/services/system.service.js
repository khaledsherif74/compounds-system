const prisma = require('../config/prisma');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const siteService = require('./site.service');
const { version: apiVersion } = require('../../package.json');

const LIMIT = 500;

exports.listErrors = async (ctx, { status = 'OPEN' } = {}) => {
  const sites = await siteService.visibleSites(ctx);
  const where = {
    siteId: { in: sites.map(s => s.id) },
    ...(status === 'OPEN' ? { resolvedAt: null } : {}),
    ...(status === 'SOLVED' ? { resolvedAt: { not: null } } : {}),
  };
  const [errors, machines, gates] = await Promise.all([
    prisma.systemError.findMany({
      where,
      orderBy: { lastSeenAt: 'desc' },
      take: LIMIT,
    }),
    prisma.machine.findMany({
      where: { siteId: where.siteId },
      select: { id: true, name: true },
    }),
    prisma.gate.findMany({
      where: { siteId: where.siteId },
      select: { id: true, gateName: true, gateCode: true },
    }),
  ]);
  return errors.map(e => ({
    id: e.id,
    siteId: e.siteId,
    siteName: sites.find(s => s.id === e.siteId)?.name ?? null,
    machineName: machines.find(m => m.id === e.machineId)?.name ?? null,
    gate: (g => (g ? `${g.gateName} · ${g.gateCode}` : null))(
      gates.find(x => x.id === e.gateId),
    ),
    level: e.level,
    kind: e.kind,
    message: e.message,
    count: e.count,
    firstSeenAt: e.firstSeenAt,
    lastSeenAt: e.lastSeenAt,
    resolvedAt: e.resolvedAt,
  }));
};

exports.resolveError = async (ctx, id, req) => {
  const sites = await siteService.visibleSites(ctx);
  const error = await prisma.systemError.findFirst({
    where: { id, siteId: { in: sites.map(s => s.id) } },
  });
  if (!error) throw new ApiError(404, 'There is no error found with that ID.');
  if (error.resolvedAt)
    throw new ApiError(409, 'This error is already marked solved.');
  const updated = await prisma.systemError.update({
    where: { id },
    data: { resolvedAt: new Date() },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'ERROR_RESOLVED',
    entity: 'SystemError',
    entityId: id,
    siteId: error.siteId,
    details: { kind: error.kind, message: error.message.slice(0, 200) },
    req,
  });
  return updated;
};

const EDITABLE_SETTINGS = [
  'compoundTimeZone',
  'deviceOfflineMinutes',
  'uploadMaxMb',
];
exports.EDITABLE_SETTINGS = EDITABLE_SETTINGS;

exports.loadSettings = async () => {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: EDITABLE_SETTINGS } },
  });
  rows.forEach(row => {
    config[row.key] = row.value;
  });
};

exports.updateSettings = async (ctx, body, req) => {
  const keys = EDITABLE_SETTINGS.filter(key => body[key] !== undefined);
  await prisma.$transaction(
    keys.map(key =>
      prisma.systemSetting.upsert({
        where: { key },
        create: { key, value: body[key] },
        update: { value: body[key] },
      }),
    ),
  );
  keys.forEach(key => {
    config[key] = body[key];
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'SETTINGS_UPDATE',
    entity: 'SystemSetting',
    details: body,
    req,
  });
  return exports.getSettings();
};

exports.getSettings = () => ({
  editable: EDITABLE_SETTINGS,
  apiVersion,
  environment: config.nodeEnv,
  baseDomain: config.baseDomain || null,
  adminSubdomain: config.adminSubdomain,
  compoundTimeZone: config.compoundTimeZone,
  deviceOfflineMinutes: config.deviceOfflineMinutes ?? 5,
  storageDriver: config.storageDriver === 'cloudinary' ? 'cloudinary' : 'local',
  cloudinaryReady: Boolean(
    config.cloudinaryCloudName &&
    config.cloudinaryApiKey &&
    config.cloudinaryApiSecret,
  ),
  uploadMaxMb: config.uploadMaxMb,
  mailReady: Boolean(config.smtpHost && config.mailFrom),
  anprKeyRequired: Boolean(config.anprApiKey),
});
