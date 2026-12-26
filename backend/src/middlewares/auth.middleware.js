const prisma = require('../config/prisma');
const { verifyToken } = require('../utils/jwt');
const { createAuthMiddleware } = require('./auth.factory');
const { deps } = require('../services/access.service');

const auth = createAuthMiddleware({
  verifyToken,
  isRevoked: async jti =>
    Boolean(await prisma.revokedToken.findUnique({ where: { jti } })),
  findUser: id => prisma.user.findUnique({ where: { id } }),
  touchUser: user =>
    prisma.user.update({ where: { id: user.id }, data: { lastActiveAt: new Date() } }),
  ...deps,
});

module.exports = auth;
