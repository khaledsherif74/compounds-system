const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const notificationService = require('../services/notification.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, data) => res.status(200).json({ status: 'success', data });

router.get('/', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, await notificationService.list(req.ctx)),
);
router.get('/unread', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, await notificationService.unread(req.ctx)),
);
router.post('/read', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, await notificationService.markRead(req.ctx)),
);
router.get('/settings', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, await notificationService.getSettings(req.ctx)),
);
router.put(
  '/settings',
  can(P.PROFILE_VIEW),
  validate({
    body: Joi.object({
      off: Joi.array()
        .items(Joi.string().valid(...notificationService.KINDS))
        .max(10)
        .required(),
      email: Joi.boolean().required(),
      family: Joi.array().items(Joi.string().uuid()).max(20).required(),
    }),
  }),
  async (req, res) =>
    send(res, await notificationService.saveSettings(req.ctx, req.body, req)),
);

module.exports = router;
