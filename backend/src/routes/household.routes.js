const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const householdService = require('../services/household.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const id = Joi.object({ id: Joi.string().uuid().required() });
const file = Joi.string().max(500);
const person = {
  fullName: Joi.string().trim().min(3).max(100),
  relation: Joi.string()
    .valid(...householdService.RELATIONS)
    .allow(null),
  phone: Joi.string().pattern(/^01\d{9}$/),
  email: Joi.string().email().allow(null, ''),
  canInvite: Joi.boolean(),
  vehicleId: Joi.string().uuid().allow(null),
};
const months = Joi.number().valid(...householdService.MONTHS);

router.get('/', can(P.HOUSEHOLD_MANAGE), async (req, res) =>
  send(res, 200, await householdService.listForOwner(req.ctx)),
);
router.get(
  '/unit/:id',
  can(P.UNITS_VIEW),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await householdService.listForUnit(req.ctx, req.params.id)),
);
router.post(
  '/',
  can(P.HOUSEHOLD_MANAGE, P.UNITS_MANAGE),
  validate({
    body: Joi.object({
      unitId: Joi.string().uuid().required(),
      kind: Joi.string().valid('FAMILY', 'DRIVER', 'MAID').required(),
      ...person,
      fullName: person.fullName.required(),
      phone: person.phone.required(),
      isChild: Joi.boolean(),
      idFront: file.required(),
      idBack: file.allow(null, ''),
      months,
    }),
  }),
  async (req, res) =>
    send(res, 201, await householdService.add(req.ctx, req.body, req)),
);
router.patch(
  '/:id',
  can(P.HOUSEHOLD_MANAGE),
  validate({ params: id, body: Joi.object(person).min(1) }),
  async (req, res) =>
    send(
      res,
      200,
      await householdService.update(req.ctx, req.params.id, req.body, req),
    ),
);
router.post(
  '/:id/pause',
  can(P.HOUSEHOLD_MANAGE, P.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({ paused: Joi.boolean().required() }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await householdService.setPaused(
        req.ctx,
        req.params.id,
        req.body.paused,
        req,
      ),
    ),
);
router.delete(
  '/:id',
  can(P.HOUSEHOLD_MANAGE, P.UNITS_MANAGE),
  validate({ params: id }),
  async (req, res) => {
    await householdService.remove(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);
router.post(
  '/:id/approve',
  can(P.UNITS_MANAGE),
  validate({ params: id, body: Joi.object({ months }) }),
  async (req, res) =>
    send(
      res,
      200,
      await householdService.approve(req.ctx, req.params.id, req.body, req),
    ),
);
router.post(
  '/:id/reject',
  can(P.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({
      reason: Joi.string().trim().min(3).max(255).required(),
    }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await householdService.reject(req.ctx, req.params.id, req.body, req),
    ),
);

module.exports = router;
