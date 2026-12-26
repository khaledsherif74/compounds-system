const vehicleService = require('../services/vehicle.service');

exports.createVehicle = async (req, res) => {
  const vehicle = await vehicleService.createVehicle(req.ctx, req.body, req);
  res.status(201).json({ status: 'success', data: vehicle });
};

exports.getVehicles = async (req, res) => {
  const result = await vehicleService.getVehicles(req.ctx, req.query);
  res.status(200).json({ status: 'success', data: result });
};

exports.getVehiclesCount = async (req, res) => {
  const count = await vehicleService.getVehiclesCount(req.ctx);
  res.status(200).json({ status: 'success', data: { count } });
};

exports.getVehicle = async (req, res) => {
  const vehicle = await vehicleService.getVehicleById(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: vehicle });
};

exports.updateVehicle = async (req, res) => {
  const vehicle = await vehicleService.updateVehicle(
    req.ctx,
    req.params.id,
    req.body,
    req,
  );
  res.status(200).json({ status: 'success', data: vehicle });
};

exports.setVehicleStatus = async (req, res) => {
  const vehicle = await vehicleService.setVehicleStatus(
    req.ctx,
    req.params.id,
    req.body.status,
    req,
  );
  res.status(200).json({ status: 'success', data: vehicle });
};

exports.deleteVehicle = async (req, res) => {
  await vehicleService.deleteVehicle(req.ctx, req.params.id, req);
  res.status(204).send();
};

exports.setAccess = async (req, res) => {
  const vehicle = await vehicleService.setAccess(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: vehicle });
};
