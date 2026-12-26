const cron = require('node-cron');
const lightService = require('../services/light.service');

const start = () => {
  cron.schedule('* * * * *', async () => {
    try {
      await lightService.poll();
    } catch (error) {
      console.error('Reading lights failed:', error.message);
    }
  });
};

module.exports = { start };
