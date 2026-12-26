const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const roleService = require('../services/role.service');
const { PERMISSIONS } = require('../constants/permissions');
const { STAFF_ROLES } = require('../constants/roleRights');

const router = express.Router();
router.use(auth());

const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const role = Joi.object({
  role: Joi.alternatives(
    Joi.string().valid(...STAFF_ROLES),
    Joi.string().pattern(/^custom:[0-9a-f-]{36}$/),
  ).required(),
});

router.get('/', can(PERMISSIONS.ROLES_MANAGE), async (req, res) =>
  send(res, 200, await roleService.getRoles(req.ctx)),
);

router.post(
  '/custom',
  can(PERMISSIONS.ROLES_MANAGE),
  validate({
    body: Joi.object({
      name: Joi.string().trim().min(2).max(40).required(),
      baseRole: Joi.string().valid('OFFICE', 'SUPERVISOR', 'GUARD').required(),
    }),
  }),
  async (req, res) => send(res, 201, await roleService.createCustom(req.ctx, req.body, req)),
);

router.delete(
  '/custom/:id',
  can(PERMISSIONS.ROLES_MANAGE),
  validate({ params: Joi.object({ id: Joi.string().uuid().required() }) }),
  async (req, res) => {
    await roleService.deleteCustom(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);

router.put(
  '/:role',
  can(PERMISSIONS.ROLES_MANAGE),
  validate({
    params: role,
    body: Joi.object({
      permissions: Joi.array().items(Joi.string().max(50)).max(50).required(),
      menuHidden: Joi.array().items(Joi.string().max(30)).max(20).default([]),
      scopes: Joi.object()
        .pattern(Joi.string().max(30), Joi.string().max(10))
        .default({}),
    }),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await roleService.saveRights(req.ctx, req.params.role, req.body, req),
    ),
);

router.post(
  '/:role/reset',
  can(PERMISSIONS.ROLES_MANAGE),
  validate({ params: role }),
  async (req, res) =>
    send(
      res,
      200,
      await roleService.resetRights(req.ctx, req.params.role, req),
    ),
);

module.exports = router;
