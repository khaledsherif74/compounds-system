const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const unitService = require('../services/unit.service');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const id = Joi.object({ id: Joi.string().uuid().required() });
const code = Joi.string().trim().min(1).max(20);
const type = Joi.string().trim().max(50);
const membershipId = Joi.string().uuid();
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });

router.get('/', can(PERMISSIONS.UNITS_VIEW), async (req, res) =>
  send(res, 200, await unitService.getUnits(req.ctx)),
);

router.get(
  '/:id',
  can(PERMISSIONS.UNITS_VIEW),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await unitService.getUnit(req.ctx, req.params.id)),
);

router.post(
  '/',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    body: Joi.object({
      code: code.required(),
      type: type.required(),
      ownerMembershipId: membershipId,
    }),
  }),
  async (req, res) =>
    send(res, 201, await unitService.createUnit(req.ctx, req.body, req)),
);

router.patch(
  '/:id/services',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({
      visitorsPaused: Joi.boolean().required(),
      reason: Joi.string().trim().max(255).allow(''),
    }),
  }),
  async (req, res) =>
    send(res, 200, await unitService.setServices(req.ctx, req.params.id, req.body, req)),
);

const places = Joi.number().integer().min(0).max(50).required();
router.patch(
  '/:id/limits',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({ FAMILY: places, DRIVER: places, MAID: places }),
  }),
  async (req, res) =>
    send(res, 200, await unitService.setLimits(req.ctx, req.params.id, req.body, req)),
);

router.patch(
  '/:id',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({ params: id, body: Joi.object({ code, type }).min(1) }),
  async (req, res) =>
    send(
      res,
      200,
      await unitService.updateUnit(req.ctx, req.params.id, req.body, req),
    ),
);

router.post(
  '/:id/owner',
  can(PERMISSIONS.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({ ownerMembershipId: membershipId.required() }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await unitService.linkOwner(req.ctx, req.params.id, req.body, req),
    ),
);

module.exports = router;
