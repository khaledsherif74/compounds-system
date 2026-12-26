const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const maintenanceService = require('../services/maintenance.service');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const month = Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])$/);
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });

router.get(
  '/',
  can(PERMISSIONS.UNITS_VIEW),
  validate({ query: Joi.object({ month: month.required() }) }),
  async (req, res) =>
    send(res, 200, await maintenanceService.getMonth(req.ctx, req.query.month)),
);
router.post(
  '/',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    body: Joi.object({
      ownerId: Joi.string().uuid().required(),
      month: month.required(),
      amount: Joi.number().min(0).max(9999999999).allow(null),
      note: Joi.string().trim().max(255).allow('', null),
    }),
  }),
  async (req, res) =>
    send(res, 201, await maintenanceService.recordPayment(req.ctx, req.body, req)),
);
router.delete(
  '/:id',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({ params: Joi.object({ id: Joi.string().uuid().required() }) }),
  async (req, res) => {
    await maintenanceService.removePayment(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);

module.exports = router;
