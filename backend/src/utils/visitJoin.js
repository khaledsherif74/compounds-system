const prisma = require('../config/prisma');

const JOIN_MS = 5000;

const attachPlateToQr = async (
  { siteId, gateId, direction, plate },
  now = new Date(),
) => {
  const qr = await prisma.accessLog.findFirst({
    where: {
      siteId,
      gateId,
      direction,
      method: 'QR',
      plateNumber: '—',
      action: { in: ['ENTRY', 'EXIT'] },
      createdAt: { gte: new Date(now - JOIN_MS) },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!qr) return null;
  const log = await prisma.accessLog.update({
    where: { id: qr.id },
    data: { plateNumber: plate, method: 'QR_PLATE' },
  });
  if (qr.visitorPassId) {
    await prisma.visitorPass.update({
      where: { id: qr.visitorPassId },
      data: { plateNumber: plate },
    });
  }
  return log;
};

module.exports = { JOIN_MS, attachPlateToQr };
