const ApiError = require('../utils/ApiError');
const { hashKey } = require('../services/device.service');

const createDeviceAuth = prisma => async (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return next(
      new ApiError(401, 'Need a machine key to access this endpoint'),
    );
  }
  const machine = await prisma.machine.findUnique({
    where: { keyHash: hashKey(header.slice(7).trim()) },
  });
  if (!machine || !machine.isActive)
    return next(new ApiError(401, 'Invalid machine key'));
  const site = await prisma.site.findUnique({ where: { id: machine.siteId } });
  if (!site || site.status !== 'ACTIVE') {
    return next(new ApiError(403, 'This compound is paused.'));
  }
  req.machine = machine;
  return next();
};

const deviceAuth = () => {
  const handler = createDeviceAuth(require('../config/prisma'));
  return (req, res, next) => handler(req, res, next).catch(next);
};

module.exports = deviceAuth;
module.exports.createDeviceAuth = createDeviceAuth;
