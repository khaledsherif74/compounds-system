const deviceService = require('../services/device.service');
const healthService = require('../services/health.service');

exports.heartbeat = async (req, res) => {
  const answer = await deviceService.heartbeat(req.machine, req.body);
  res.status(200).json({ status: 'success', data: answer });
};

exports.reportError = async (req, res) => {
  await deviceService.reportError(req.machine, req.body);
  res.status(200).json({ status: 'success' });
};

exports.createMachine = async (req, res) => {
  const result = await deviceService.createMachine(req.ctx, req.params.id, req.body, req);
  res.status(201).json({ status: 'success', data: result });
};

exports.siteHealth = async (req, res) => {
  const health = await healthService.getSiteHealth(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: health });
};
