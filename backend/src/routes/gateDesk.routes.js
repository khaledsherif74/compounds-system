const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const gateDeskService = require('../services/gateDesk.service');
const appIdService = require('../services/appId.service');
const { requireSite } = require('../utils/scope');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const id = Joi.object({ id: Joi.string().uuid().required() });
const reason = Joi.string().trim().min(3).max(255);

router.get('/waiting', can(P.GATE_DESK_VIEW), async (req, res) =>
  send(res, 200, await gateDeskService.waiting(req.ctx)),
);
router.post(
  '/waiting/:id',
  can(P.GATES_OPEN),
  validate({
    params: id,
    body: Joi.object({
      approve: Joi.boolean().required(),
      reason: reason.allow(''),
    }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await gateDeskService.decide(req.ctx, req.params.id, req.body, req),
    ),
);
router.post(
  '/open',
  can(P.GATES_OPEN),
  validate({
    body: Joi.object({
      gateId: Joi.string().uuid().required(),
      direction: Joi.string().valid('IN', 'OUT').required(),
      reason: reason.required(),
      plate: Joi.string().trim().max(30).allow(''),
    }),
  }),
  async (req, res) =>
    send(res, 201, await gateDeskService.openByHand(req.ctx, req.body, req)),
);
router.get(
  '/plates',
  can(P.PLATES_SEARCH),
  validate({
    query: Joi.object({ q: Joi.string().trim().min(1).max(30).required() }),
  }),
  async (req, res) =>
    send(res, 200, await gateDeskService.searchPlate(req.ctx, req.query.q)),
);
router.get('/banned-plates', can(P.PLATES_SEARCH), async (req, res) =>
  send(res, 200, await gateDeskService.listBanned(req.ctx)),
);
router.post(
  '/emergency',
  can(P.GATES_EMERGENCY),
  validate({
    body: Joi.object({
      open: Joi.boolean().required(),
      reason: Joi.string().trim().min(3).max(255).required(),
    }),
  }),
  async (req, res) =>
    send(res, 200, await gateDeskService.emergency(req.ctx, req.body, req)),
);
router.post(
  '/banned-plates',
  can(P.PLATES_BAN),
  validate({
    body: Joi.object({
      plateLetters: Joi.string().trim().min(1).max(20).required(),
      plateNumbers: Joi.string().trim().min(1).max(10).required(),
      reason: reason.required(),
    }),
  }),
  async (req, res) =>
    send(res, 201, await gateDeskService.ban(req.ctx, req.body, req)),
);
router.delete(
  '/banned-plates/:id',
  can(P.PLATES_BAN),
  validate({ params: id }),
  async (req, res) => {
    await gateDeskService.unban(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);

router.post(
  '/app-id',
  can(P.GATE_DESK_VIEW),
  validate({
    body: Joi.object({ code: Joi.string().trim().max(200).required() }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await appIdService.verify(requireSite(req.ctx), req.body.code),
    ),
);

module.exports = router;
