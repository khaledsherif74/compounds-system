const accessLogService = require('../services/accessLog.service');

exports.createAccessLog = async (req, res) => {
  const log = await accessLogService.createAccessLog(req.ctx, req.body);
  res.status(201).json({ status: 'success', data: log });
};

exports.getAccessLogs = async (req, res) => {
  const { vehicleId, ownerId, action, direction, gateId, from, to, page, limit } =
    req.query;

  const filter = ownerId
    ? await accessLogService.ownerFilter(req.ctx, ownerId)
    : {};
  if (vehicleId) filter.vehicleId = vehicleId;
  if (action) filter.action = action;
  if (direction) filter.direction = direction;
  if (gateId) filter.gateId = gateId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.gte = new Date(from);
    if (to) filter.createdAt.lte = new Date(to);
  }

  const result = await accessLogService.getAccessLogs(req.ctx, filter, page, limit);
  res.status(200).json({ status: 'success', data: result });
};

exports.getMyAccessLogs = async (req, res) => {
  const { page, limit } = req.query;
  const result = await accessLogService.getMyAccessLogs(req.ctx, page, limit);
  res.status(200).json({ status: 'success', data: result });
};

exports.getAccessLog = async (req, res) => {
  const log = await accessLogService.getAccessLog(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: log });
};
