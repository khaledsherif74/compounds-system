const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const ownerSignupService = require('../services/ownerSignup.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
const send = (res, status, data) => res.status(status).json({ status: 'success', data });

const token = Joi.object({ token: Joi.string().hex().length(48).required() });
const id = Joi.object({ id: Joi.string().uuid().required() });
const person = {
  firstName: Joi.string().trim().min(2).max(50).required(),
  lastName: Joi.string().trim().min(2).max(50).required(),
  phone: Joi.string()
    .pattern(/^01\d{9}$/)
    .required(),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(150).allow(null, ''),
};

// Public: opened from the invitation link, before the owner has an account.
router.get('/join/:token', validate({ params: token }), async (req, res) =>
  send(res, 200, await ownerSignupService.openLink(req.params.token, req.tenant)),
);
router.post(
  '/join/:token',
  validate({
    params: token,
    body: Joi.object({
      ...person,
      unitCode: Joi.string().trim().min(1).max(20).required(),
      password: Joi.string().min(8).max(72).required(),
    }),
  }),
  async (req, res) =>
    send(res, 201, await ownerSignupService.signUp(req.params.token, req.body, req.tenant)),
);

router.use(auth(), can(P.USERS_MANAGE));
router.get('/', async (req, res) => send(res, 200, await ownerSignupService.list(req.ctx)));
router.post('/link', async (req, res) =>
  send(res, 201, await ownerSignupService.newLink(req.ctx, req)),
);
router.post(
  '/:id/accept',
  validate({
    params: id,
    body: Joi.object({ ...person, unitId: Joi.string().uuid().required() }),
  }),
  async (req, res) =>
    send(res, 200, await ownerSignupService.accept(req.ctx, req.params.id, req.body, req)),
);
router.post(
  '/:id/reject',
  validate({
    params: id,
    body: Joi.object({ reason: Joi.string().trim().min(3).max(255).required() }),
  }),
  async (req, res) => {
    await ownerSignupService.reject(req.ctx, req.params.id, req.body, req);
    send(res, 200, null);
  },
);

module.exports = router;
