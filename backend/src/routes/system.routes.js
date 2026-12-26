const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const systemService = require('../services/system.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, data) => res.status(200).json({ status: 'success', data });

router.get(
  '/errors',
  can(P.SITES_VIEW),
  validate({ query: Joi.object({ status: Joi.string().valid('OPEN', 'SOLVED', 'ALL').default('OPEN') }) }),
  async (req, res) => send(res, await systemService.listErrors(req.ctx, req.query)),
);
router.patch(
  '/errors/:id/resolve',
  can(P.DEVICES_CONTROL),
  validate({ params: Joi.object({ id: Joi.string().uuid().required() }) }),
  async (req, res) => send(res, await systemService.resolveError(req.ctx, req.params.id, req)),
);
router.get('/settings', can(P.SITES_VIEW), (req, res) => send(res, systemService.getSettings()));

const validTimeZone = (value, helpers) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return helpers.message('Unknown time zone.');
  }
};
router.patch(
  '/settings',
  can(P.SITES_MANAGE),
  validate({
    body: Joi.object({
      compoundTimeZone: Joi.string().max(64).custom(validTimeZone),
      deviceOfflineMinutes: Joi.number().integer().min(1).max(1440),
      uploadMaxMb: Joi.number().integer().min(1).max(50),
    }).min(1),
  }),
  async (req, res) => send(res, await systemService.updateSettings(req.ctx, req.body, req)),
);

module.exports = router;
