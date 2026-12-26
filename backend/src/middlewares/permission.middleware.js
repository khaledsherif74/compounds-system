const ApiError = require('../utils/ApiError');

const can =
  (...permissions) =>
  (req, res, next) => {
    if (!req.ctx) {
      return next(new ApiError(401, 'Access denied. Please, Log in first.'));
    }
    const allowed = permissions.some(p => req.ctx.permissions.includes(p));
    if (!allowed) {
      return next(
        new ApiError(403, "You don't have permission to perform this action."),
      );
    }
    return next();
  };

module.exports = can;
