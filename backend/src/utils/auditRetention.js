const AUDIT_RETENTION_YEARS = 5;

const auditCutoff = (now = new Date()) => {
  const year = now.getUTCFullYear() - AUDIT_RETENTION_YEARS;
  const month = now.getUTCMonth();
  const shifted = new Date(now.getTime());
  shifted.setUTCFullYear(year, month, now.getUTCDate());
  if (shifted.getUTCMonth() !== month) {
    shifted.setUTCFullYear(year, month + 1, 0);
  }
  return shifted;
};

const purgeExpiredAuditLogs = async (prisma, now = new Date()) => {
  const { count } = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: auditCutoff(now) } },
  });
  return count;
};

module.exports = { AUDIT_RETENTION_YEARS, auditCutoff, purgeExpiredAuditLogs };
