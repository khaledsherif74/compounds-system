const auditService = require('../services/audit.service');
exports.getLogs = async (req, res) => {
  const { userId, action, entity, from, to, page, limit } = req.query;
  const filter = {};
  if (userId) filter.userId = userId;
  if (action) filter.action = action;
  if (entity) filter.entity = entity;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.gte = new Date(from);
    if (to) filter.createdAt.lte = new Date(to);
  }
  const result = await auditService.getLogs(req.ctx, filter, page, limit);
  res.status(200).json({ status: 'success', data: result });
};
