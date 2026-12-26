const { nodeEnv } = require('./env');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient({
  log: nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
});

module.exports = prisma;
