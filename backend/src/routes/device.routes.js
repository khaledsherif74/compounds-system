const express = require('express');
const validate = require('../middlewares/validate.middleware');
const deviceAuth = require('../middlewares/deviceAuth.middleware');
const deviceValidation = require('../validations/device.validation');
const deviceController = require('../controllers/device.controller');
const Joi = require('joi');
const qrScanService = require('../services/qrScan.service');
const remoteService = require('../services/remote.service');

const router = express.Router();

router.use(deviceAuth());

router.post(
  '/heartbeat',
  validate(deviceValidation.heartbeat),
  deviceController.heartbeat,
);
router.post(
  '/errors',
  validate(deviceValidation.reportError),
  deviceController.reportError,
);

router.post(
  '/qr-scan',
  validate({
    body: Joi.object({
      code: Joi.string().trim().min(8).max(100).required(),
      gateCode: Joi.string().trim().max(50).required(),
      direction: Joi.string().valid('entry', 'exit').default('entry'),
    }),
  }),
  async (req, res) =>
    res
      .status(200)
      .json({
        status: 'success',
        data: await qrScanService.scan(req.machine, req.body),
      }),
);

router.post(
  '/commands/:id/result',
  validate({
    params: Joi.object({ id: Joi.string().uuid().required() }),
    body: Joi.object({
      ok: Joi.boolean().required(),
      output: Joi.string().allow('').max(20000),
    }),
  }),
  async (req, res) => {
    await remoteService.reportResult(req.machine, req.params.id, req.body);
    res.status(200).json({ status: 'success' });
  },
);

module.exports = router;
