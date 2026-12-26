const gateService = require('../services/gate.service');

exports.createGate = async (req, res) => {
  const gate = await gateService.createGate(req.ctx, req.body, req);
  res.status(201).json({ status: 'success', data: gate });
};

exports.getGates = async (req, res) => {
  const result = await gateService.getGates(req.ctx, req.query);
  res.status(200).json({ status: 'success', data: result });
};

exports.getGate = async (req, res) => {
  const gate = await gateService.getGateById(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: gate });
};

exports.updateGate = async (req, res) => {
  const gate = await gateService.updateGate(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: gate });
};

exports.setGateActive = async (req, res) => {
  const gate = await gateService.setGateActive(
    req.ctx,
    req.params.id,
    req.body.isActive,
    req,
  );
  res.status(200).json({ status: 'success', data: gate });
};

exports.toggleGate = async (req, res) => {
  const gate = await gateService.toggleGate(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: gate });
};

exports.deleteGate = async (req, res) => {
  await gateService.deleteGate(req.ctx, req.params.id, req);
  res.status(204).send();
};

exports.testOpen = async (req, res) => {
  const result = await gateService.testOpen(req.ctx, req.body, req);
  res.status(200).json({ status: 'success', data: result });
};

exports.toggleCamera = async (req, res) => {
  const camera = await gateService.toggleCamera(
    req.ctx,
    req.params.id,
    { isEnabled: req.body.isActive, reason: req.body.reason },
    req,
  );
  res.status(200).json({ status: 'success', data: camera });
};
