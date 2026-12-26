const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const siteService = require('./site.service');
const mailService = require('./mail.service');

const KINDS = [
  'REBOOT',
  'RESTART_SERVICE',
  'UPDATE',
  'GET_LOGS',
  'TEST_CAMERA',
];
const NOT_FOUND = 'There is no machine found with that ID.';
const PER_HEARTBEAT = 5;

const findMachine = async (ctx, id) => {
  const machine = await prisma.machine.findFirst({ where: { id } });
  if (!machine) throw new ApiError(404, NOT_FOUND);
  await siteService.getSiteById(ctx, machine.siteId).catch(() => {
    throw new ApiError(404, NOT_FOUND);
  });
  return machine;
};

const audit = (ctx, req, action, machine, details) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Machine',
    entityId: machine.id,
    siteId: machine.siteId,
    details,
    req,
  });

const queue = async (
  ctx,
  machine,
  { kind, reason = null, payload = null },
  req,
) => {
  if (!machine.isActive)
    throw new ApiError(409, 'This machine is switched off.');
  const command = await prisma.machineCommand.create({
    data: {
      siteId: machine.siteId,
      machineId: machine.id,
      kind,
      reason,
      payload,
      requestedById: ctx.user.id,
    },
  });
  await audit(ctx, req, 'MACHINE_COMMAND', machine, {
    kind,
    commandId: command.id,
    reason,
    payload,
  });
  return command;
};

exports.queueCommand = async (ctx, id, body, req) => {
  const machine = await findMachine(ctx, id);
  if (body.kind === 'TEST_CAMERA' && !body.payload?.streamUrl)
    throw new ApiError(400, 'Give the camera stream address to test.');
  return queue(ctx, machine, body, req);
};

exports.updateAll = async (ctx, { reason }, req) => {
  const ids = (await siteService.visibleSites(ctx)).map(s => s.id);
  const machines = await prisma.machine.findMany({
    where: { siteId: { in: ids }, isActive: true },
  });
  const queued = [];
  for (const m of machines)
    queued.push(await queue(ctx, m, { kind: 'UPDATE', reason }, req));
  return { queued: queued.length };
};

exports.listCommands = async (ctx, id) => {
  const machine = await findMachine(ctx, id);
  return prisma.machineCommand.findMany({
    where: { machineId: machine.id },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
};

exports.cancelCommand = async (ctx, id, commandId, req) => {
  const machine = await findMachine(ctx, id);
  const { count } = await prisma.machineCommand.deleteMany({
    where: { id: commandId, machineId: machine.id, status: 'QUEUED' },
  });
  if (!count)
    throw new ApiError(
      409,
      'Only a command the machine has not picked up yet can be cancelled.',
    );
  await audit(ctx, req, 'MACHINE_COMMAND_CANCELLED', machine, { commandId });
};

exports.openSession = async (ctx, id, { reason }, req) => {
  const machine = await findMachine(ctx, id);
  if (!machine.remoteAddress)
    throw new ApiError(409, 'Set the Tailscale address of this machine first.');
  await audit(ctx, req, 'REMOTE_SESSION_OPENED', machine, {
    reason,
    address: machine.remoteAddress,
  });
  const managers = await prisma.membership.findMany({
    where: { siteId: machine.siteId, role: 'MANAGER', isActive: true },
    include: { user: true },
  });
  const who = `${ctx.user.firstName} ${ctx.user.lastName}`;
  const site = await prisma.site.findUnique({ where: { id: machine.siteId } });
  for (const m of managers) {
    if (!m.user?.isActive || !m.user.email) continue;
    mailService
      .sendAlertEmail({
        to: m.user.email,
        title: `Elhelb connected to gate machine ${machine.name}`,
        titleAr: `اتصل فريق الحلب بجهاز البوابة ${machine.name}`,
        site,
        lines: [
          `${who} (Elhelb) opened a remote session on ${machine.name}.`,
          `Reason: ${reason}`,
        ],
      })
      .catch(() => {});
  }
  return {
    command: `tailscale ssh ${machine.remoteAddress}`,
    address: machine.remoteAddress,
  };
};

exports.sessions = async (ctx, id) => {
  const machine = await findMachine(ctx, id);
  const rows = await prisma.auditLog.findMany({
    where: { entityId: machine.id, action: 'REMOTE_SESSION_OPENED' },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: { user: { select: { firstName: true, lastName: true } } },
  });
  return rows.map(r => ({
    id: r.id,
    at: r.createdAt,
    by: r.user ? `${r.user.firstName} ${r.user.lastName}` : null,
    reason: r.details?.reason ?? null,
  }));
};

exports.takeCommands = async (machine, now = new Date()) => {
  const waiting = await prisma.machineCommand.findMany({
    where: { machineId: machine.id, status: 'QUEUED' },
    orderBy: { createdAt: 'asc' },
    take: PER_HEARTBEAT,
  });
  if (!waiting.length) return [];
  await prisma.machineCommand.updateMany({
    where: { id: { in: waiting.map(c => c.id) }, status: 'QUEUED' },
    data: { status: 'SENT', sentAt: now },
  });
  return waiting.map(c => ({
    id: c.id,
    kind: c.kind,
    payload: c.payload ?? null,
  }));
};

exports.reportResult = async (
  machine,
  commandId,
  { ok, output = '' },
  now = new Date(),
) => {
  const { count } = await prisma.machineCommand.updateMany({
    where: { id: commandId, machineId: machine.id, status: 'SENT' },
    data: {
      status: ok ? 'DONE' : 'FAILED',
      output: String(output).slice(0, 20000),
      doneAt: now,
    },
  });
  if (!count)
    throw new ApiError(404, 'No command waiting for a result with that ID.');
};

exports.KINDS = KINDS;
