const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const tenancyService = require('../services/tenancy.service');
const unitService = require('../services/unit.service');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const id = Joi.object({ id: Joi.string().uuid().required() });
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });

router.get('/', can(PERMISSIONS.UNITS_VIEW), async (req, res) =>
  send(res, 200, await tenancyService.getTenancies(req.ctx)),
);
router.get('/owners', can(PERMISSIONS.UNITS_VIEW), async (req, res) =>
  send(res, 200, await unitService.getOwners(req.ctx)),
);
router.get(
  '/owners/:id',
  can(PERMISSIONS.UNITS_VIEW),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await unitService.getOwner(req.ctx, req.params.id)),
);
router.post(
  '/',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    body: Joi.object({
      unitId: Joi.string().uuid().required(),
      firstName: Joi.string().trim().min(2).max(50).required(),
      lastName: Joi.string().trim().min(2).max(50).required(),
      phone: Joi.string()
        .pattern(/^01\d{9}$/)
        .required(),
      email: Joi.string().email().allow(null, ''),
    }),
  }),
  async (req, res) =>
    send(res, 201, await tenancyService.addTenant(req.ctx, req.body, req)),
);
router.post(
  '/:id/confirm',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await tenancyService.confirm(req.ctx, req.params.id, req)),
);
router.post(
  '/:id/reject',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({
      reason: Joi.string().trim().min(5).max(255).required(),
    }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await tenancyService.reject(req.ctx, req.params.id, req.body, req),
    ),
);
router.post(
  '/:id/end',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await tenancyService.end(req.ctx, req.params.id, req)),
);
router.post(
  '/:id/reactivate',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await tenancyService.reactivate(req.ctx, req.params.id, req)),
);

module.exports = router;
