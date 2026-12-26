const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const notificationService = require('./notification.service');
const { requireSite } = require('../utils/scope');

const shape = p => ({ ...p, amount: p.amount == null ? null : Number(p.amount) });

exports.getMonth = async (ctx, month) => {
  const siteId = requireSite(ctx);
  const payments = await prisma.maintenancePayment.findMany({
    where: { siteId, month },
    orderBy: { paidAt: 'desc' },
  });
  return { month, payments: payments.map(shape) };
};

exports.recordPayment = async (ctx, { ownerId, month, amount, note }, req) => {
  const siteId = requireSite(ctx);
  const owns = await prisma.unit.findFirst({ where: { siteId, ownerId } });
  if (!owns) throw new ApiError(404, 'There is no owner with a unit found with that ID.');
  const exists = await prisma.maintenancePayment.findFirst({
    where: { siteId, ownerId, month },
  });
  if (exists) throw new ApiError(409, 'This owner is already marked as paid for this month.');
  const payment = await prisma.maintenancePayment.create({
    data: {
      siteId,
      ownerId,
      month,
      amount: amount ?? null,
      note: note || null,
      recordedById: ctx.user.id,
    },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'MAINTENANCE_PAID',
    entity: 'MaintenancePayment',
    entityId: payment.id,
    details: { ownerId, month, amount: amount ?? null },
    req,
  });
  await notificationService.paymentRecorded(siteId, ownerId, month);
  return shape(payment);
};

exports.removePayment = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const payment = await prisma.maintenancePayment.findFirst({ where: { id, siteId } });
  if (!payment) throw new ApiError(404, 'There is no payment found with that ID.');
  await prisma.maintenancePayment.delete({ where: { id } });
  await auditService.log({
    userId: ctx.user.id,
    action: 'MAINTENANCE_UNPAID',
    entity: 'MaintenancePayment',
    entityId: id,
    details: { ownerId: payment.ownerId, month: payment.month },
    req,
  });
};
