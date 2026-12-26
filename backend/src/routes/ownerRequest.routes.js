const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const requestService = require('../services/ownerRequest.service');
const {
  plateLetters,
  plateNumbers,
} = require('../validations/vehicle.validation');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const id = Joi.object({ id: Joi.string().uuid().required() });

const changes = Joi.object({
  plateLetters,
  plateNumbers,
  brand: Joi.string().max(100).allow(null, ''),
  color: Joi.string().max(50).allow(null, ''),
  licenseImage: Joi.string().max(500).allow(null, ''),
  licenseBackImage: Joi.string().max(500).allow(null, ''),
}).min(1);

router.post(
  '/',
  can(P.PROFILE_VIEW),
  validate({
    body: Joi.object({
      kind: Joi.string()
        .valid(
          'CAR_EDIT',
          'CAR_REMOVE',
          'MORE_CARS',
          'PHONE_CHANGE',
          'MORE_PEOPLE',
        )
        .required(),
      vehicleId: Joi.string()
        .uuid()
        .when('kind', {
          is: Joi.valid('CAR_EDIT', 'CAR_REMOVE'),
          then: Joi.required(),
          otherwise: Joi.forbidden(),
        }),
      changes: changes.when('kind', {
        is: 'CAR_EDIT',
        then: Joi.required(),
        otherwise: Joi.forbidden(),
      }),
      count: Joi.number()
        .integer()
        .min(1)
        .max(5)
        .when('kind', {
          is: Joi.valid('MORE_CARS', 'MORE_PEOPLE'),
          then: Joi.required(),
          otherwise: Joi.forbidden(),
        }),
      unitId: Joi.string()
        .uuid()
        .when('kind', {
          is: 'MORE_PEOPLE',
          then: Joi.required(),
          otherwise: Joi.forbidden(),
        }),
      household: Joi.string()
        .valid('FAMILY', 'DRIVER', 'MAID')
        .when('kind', {
          is: 'MORE_PEOPLE',
          then: Joi.required(),
          otherwise: Joi.forbidden(),
        }),
      phone: Joi.string()
        .pattern(/^01\d{9}$/)
        .when('kind', {
          is: 'PHONE_CHANGE',
          then: Joi.required(),
          otherwise: Joi.forbidden(),
        }),
      note: Joi.string().trim().max(500).allow(''),
    }),
  }),
  async (req, res) =>
    send(res, 201, await requestService.create(req.ctx, req.body, req)),
);
router.get('/mine', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, 200, await requestService.mine(req.ctx)),
);
router.delete(
  '/:id',
  can(P.PROFILE_VIEW),
  validate({ params: id }),
  async (req, res) => {
    await requestService.cancel(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);
router.get(
  '/',
  can(P.VEHICLES_REVIEW, P.USERS_MANAGE, P.UNITS_MANAGE),
  validate({
    query: Joi.object({
      status: Joi.string()
        .valid('PENDING', 'APPROVED', 'REJECTED', 'ALL')
        .default('PENDING'),
    }),
  }),
  async (req, res) =>
    send(res, 200, await requestService.list(req.ctx, req.query)),
);
router.post(
  '/:id/decide',
  can(P.VEHICLES_REVIEW, P.USERS_MANAGE, P.UNITS_MANAGE),
  validate({
    params: id,
    body: Joi.object({
      approve: Joi.boolean().required(),
      reason: Joi.string().trim().min(3).max(255).allow(''),
    }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await requestService.decide(req.ctx, req.params.id, req.body, req),
    ),
);

module.exports = router;
