const crypto = require('crypto');
const ApiError = require('../utils/ApiError');

const digest = value =>
  crypto.createHash('sha256').update(String(value)).digest();

const createAnprAuth =
  (config, { optional = false } = {}) =>
  (req, res, next) => {
    if (!config.anprApiKey) {
      if (optional) return next();
      return next(
        new ApiError(500, 'ANPR_API_KEY not defined in server settings (.env)'),
      );
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Need an API key to access this endpoint'));
    }

    const key = authHeader.split(' ')[1] || '';
    if (!crypto.timingSafeEqual(digest(key), digest(config.anprApiKey))) {
      return next(new ApiError(401, 'Invalid API key'));
    }

    return next();
  };

const anprAuth = options => createAnprAuth(require('../config/env'), options);

module.exports = anprAuth;
module.exports.createAnprAuth = createAnprAuth;
