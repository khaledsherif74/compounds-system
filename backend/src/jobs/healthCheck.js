const cron = require('node-cron');
const healthCheckService = require('../services/healthCheck.service');

const start = () => {
  cron.schedule('* * * * *', async () => {
    try {
      const r = await healthCheckService.runChecks();
      if (r.opened || r.resolved)
        console.log(
          `Health check: ${r.opened} new problem(s), ${r.resolved} cleared`,
        );
    } catch (error) {
      console.error('Health check failed:', error.message);
    }
  });
};

module.exports = { start };
