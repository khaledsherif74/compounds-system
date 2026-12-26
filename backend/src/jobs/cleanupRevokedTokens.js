const cron = require('node-cron');
const prisma = require('../config/prisma');

const run = async () => {
  const tokens = await prisma.revokedToken.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  const alerts = await prisma.notification.deleteMany({
    where: {
      createdAt: { lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
    },
  });
  return { revokedTokens: tokens.count, oldAlerts: alerts.count };
};

const start = () => {
  cron.schedule('0 3 * * *', async () => {
    try {
      const r = await run();
      console.log(
        `Cleanup: ${r.revokedTokens} expired revoked tokens, ${r.oldAlerts} old Activity alerts`,
      );
    } catch (error) {
      console.error('Cleanup failed:', error.message);
    }
  });
};

module.exports = { start, run };
