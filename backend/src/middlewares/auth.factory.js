const ApiError = require('../utils/ApiError');
const { createAccessResolver } = require('../utils/access');
const { applyViewMode } = require('../utils/viewMode');

const TOUCH_EVERY_MS = 60_000;

const createAuthMiddleware = ({
  verifyToken,
  isRevoked,
  findUser,
  findMembership,
  hasAdminAccess,
  findOnlySite,
  findRoleRights,
  touchUser,
}) => {
  const resolve = createAccessResolver({
    findMembership,
    hasAdminAccess,
    findOnlySite,
    findRoleRights,
  });

  return () => async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.split(' ')[1]
          : null;
      const token = req.cookies?.token || bearerToken;

      if (!token)
        throw new ApiError(401, 'Please log in to reach this endpoint.');

      let payload;
      try {
        payload = verifyToken(token);
      } catch (err) {
        throw new ApiError(401, 'Token is invalid or expired.');
      }

      if (await isRevoked(payload.jti)) {
        throw new ApiError(401, 'Token has been revoked. Please log in again.');
      }

      const user = await findUser(payload.sub);
      if (!user || !user.isActive) {
        throw new ApiError(
          401,
          'The user is not found or has been deactivated.',
        );
      }

      const access = await resolve(user, req.tenant);
      if (!access.ok) throw new ApiError(access.status, access.message);

      req.user = user;
      req.ctx = applyViewMode(req, access.ctx);
      req.tokenPayload = payload;
      if (
        touchUser &&
        (!user.lastActiveAt || Date.now() - user.lastActiveAt > TOUCH_EVERY_MS)
      ) {
        touchUser(user).catch(() => {});
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
};

module.exports = { createAuthMiddleware };
