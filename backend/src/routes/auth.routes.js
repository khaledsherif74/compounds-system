const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const authValidation = require('../validations/auth.validation');
const authController = require('../controllers/auth.controller');
const authService = require('../services/auth.service');

const router = express.Router();

router.post('/login', validate(authValidation.login), authController.login);
// Public: the sign-in and sign-up pages show the name of the compound at this address.
router.get('/site', (req, res) =>
  res.status(200).json({
    status: 'success',
    data: { name: req.tenant?.site?.name ?? null },
  }),
);
router.get('/me', auth(), authController.me);
router.patch(
  '/me',
  auth(),
  validate(authValidation.updateMe),
  async (req, res) =>
    res
      .status(200)
      .json({
        status: 'success',
        data: await authService.updateMe(req.ctx, req.body, req),
      }),
);

router.post(
  '/reset-password',
  validate(authValidation.resetPassword),
  authController.resetPassword,
);
router.patch(
  '/password',
  auth(),
  validate(authValidation.updatePassword),
  authController.updatePassword,
);
router.post('/logout', auth(), authController.logout);
router.post(
  '/feedback',
  auth(),
  validate(authValidation.feedback),
  async (req, res) =>
    res
      .status(201)
      .json({
        status: 'success',
        data: await authService.sendFeedback(req.ctx, req.body, req),
      }),
);
router.post(
  '/view-mode',
  auth(),
  validate(authValidation.viewMode),
  authController.setViewMode,
);

module.exports = router;
