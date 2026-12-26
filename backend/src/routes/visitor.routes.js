const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const visitorService = require('../services/visitor.service');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });

router.get(
  '/',
  can(PERMISSIONS.VISITORS_VIEW, PERMISSIONS.VISITORS_CREATE),
  validate({
    query: Joi.object({ day: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/) }),
  }),
  async (req, res) =>
    send(res, 200, await visitorService.getPasses(req.ctx, req.query)),
);

router.post(
  '/',
  can(PERMISSIONS.VISITORS_CREATE),
  validate({
    body: Joi.object({
      unitId: Joi.string().uuid().required(),
      visitorName: Joi.string().trim().min(2).max(100).required(),
      visitorPhone: Joi.string()
        .trim()
        .pattern(/^\+?[0-9]{7,15}$/)
        .allow('', null),
      kind: Joi.string().valid('GUEST', 'DELIVERY').default('GUEST'),
    }),
  }),
  async (req, res) =>
    send(res, 201, await visitorService.createPass(req.ctx, req.body, req)),
);

module.exports = router;
