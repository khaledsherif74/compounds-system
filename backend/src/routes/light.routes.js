const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const lightService = require('../services/light.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const id = Joi.object({ id: Joi.string().uuid().required() });
const name = Joi.string().trim().min(1).max(60);
const on = Joi.boolean().required();
const rule = Joi.object({
  at: Joi.string().valid('sunset', 'sunrise', 'time').required(),
  time: Joi.string()
    .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
    .when('at', {
      is: 'time',
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  offset: Joi.number()
    .integer()
    .min(-180)
    .max(180)
    .when('at', {
      is: 'time',
      then: Joi.forbidden(),
      otherwise: Joi.optional().default(0),
    }),
})
  .allow(null)
  .required();

router.get('/', can(P.LIGHTS_VIEW), async (req, res) =>
  send(res, 200, await lightService.list(req.ctx)),
);
router.get(
  '/energy',
  can(P.LIGHTS_VIEW),
  validate({
    query: Joi.object({
      range: Joi.string()
        .valid(...lightService.RANGES)
        .default('24h'),
    }),
  }),
  async (req, res) =>
    send(res, 200, await lightService.energy(req.ctx, req.query.range)),
);
router.post(
  '/area',
  can(P.LIGHTS_CONTROL),
  validate({ body: Joi.object({ area: name.required(), on }) }),
  async (req, res) =>
    send(res, 200, await lightService.setArea(req.ctx, req.body, req)),
);
router.put(
  '/schedule',
  can(P.LIGHTS_CONTROL),
  validate({
    body: Joi.object({ area: name.required(), on: rule, off: rule }),
  }),
  async (req, res) =>
    send(res, 200, await lightService.setSchedule(req.ctx, req.body, req)),
);
router.post(
  '/:id/switch',
  can(P.LIGHTS_CONTROL),
  validate({ params: id, body: Joi.object({ on }) }),
  async (req, res) =>
    send(
      res,
      200,
      await lightService.setLight(req.ctx, req.params.id, req.body.on, req),
    ),
);
router.post(
  '/',
  can(P.LIGHTS_MANAGE),
  validate({
    body: Joi.object({
      name: name.required(),
      area: name.required(),
      deviceId: Joi.string()
        .trim()
        .pattern(/^[A-Za-z0-9]{4,40}$/)
        .required(),
      channel: Joi.number().integer().min(0).max(7).default(0),
    }),
  }),
  async (req, res) =>
    send(res, 201, await lightService.create(req.ctx, req.body, req)),
);
router.patch(
  '/:id',
  can(P.LIGHTS_MANAGE),
  validate({
    params: id,
    body: Joi.object({ name, area: name }).min(1),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await lightService.update(req.ctx, req.params.id, req.body, req),
    ),
);
router.delete(
  '/:id',
  can(P.LIGHTS_MANAGE),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await lightService.remove(req.ctx, req.params.id, req)),
);

module.exports = router;
