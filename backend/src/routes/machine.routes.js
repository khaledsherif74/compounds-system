const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const machineService = require('../services/machine.service');
const remoteService = require('../services/remote.service');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const id = Joi.object({ id: Joi.string().uuid().required() });

router.get('/', can(PERMISSIONS.SITES_VIEW), async (req, res) => {
  res.status(200).json({
    status: 'success',
    data: await machineService.listMachines(req.ctx),
  });
});

router.patch(
  '/:id',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({
    params: id,
    body: Joi.object({
      name: Joi.string().trim().min(2).max(100),
      deviceType: Joi.string().trim().max(50).allow(null, ''),
      isActive: Joi.boolean(),
      remoteAddress: Joi.string()
        .trim()
        .max(120)
        .pattern(/^([a-z0-9._-]+@)?[a-z0-9.-]+$/i)
        .allow(null, ''),
    }).min(1),
  }),
  async (req, res) => {
    const machine = await machineService.updateMachine(
      req.ctx,
      req.params.id,
      req.body,
      req,
    );
    res.status(200).json({ status: 'success', data: machine });
  },
);

router.post(
  '/:id/new-key',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({ params: id }),
  async (req, res) => {
    const result = await machineService.newKey(req.ctx, req.params.id, req);
    res.status(200).json({ status: 'success', data: result });
  },
);

const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const reason = Joi.string().trim().min(3).max(255);
router.post(
  '/update-all',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({ body: Joi.object({ reason: reason.required() }) }),
  async (req, res) =>
    send(res, 200, await remoteService.updateAll(req.ctx, req.body, req)),
);
router.get(
  '/:id/commands',
  can(PERMISSIONS.SITES_VIEW),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await remoteService.listCommands(req.ctx, req.params.id)),
);
router.post(
  '/:id/commands',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({
    params: id,
    body: Joi.object({
      kind: Joi.string()
        .valid(...remoteService.KINDS)
        .required(),
      reason: reason.allow('', null),
      payload: Joi.object({
        streamUrl: Joi.string().trim().max(500),
        version: Joi.string().trim().max(50),
      }).allow(null),
    }),
  }),
  async (req, res) =>
    send(
      res,
      201,
      await remoteService.queueCommand(req.ctx, req.params.id, req.body, req),
    ),
);
router.delete(
  '/:id/commands/:commandId',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({
    params: Joi.object({
      id: Joi.string().uuid().required(),
      commandId: Joi.string().uuid().required(),
    }),
  }),
  async (req, res) => {
    await remoteService.cancelCommand(
      req.ctx,
      req.params.id,
      req.params.commandId,
      req,
    );
    res.status(204).end();
  },
);
router.post(
  '/:id/remote-session',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate({ params: id, body: Joi.object({ reason: reason.required() }) }),
  async (req, res) =>
    send(
      res,
      200,
      await remoteService.openSession(req.ctx, req.params.id, req.body, req),
    ),
);
router.get(
  '/:id/sessions',
  can(PERMISSIONS.SITES_VIEW),
  validate({ params: id }),
  async (req, res) =>
    send(res, 200, await remoteService.sessions(req.ctx, req.params.id)),
);

module.exports = router;
