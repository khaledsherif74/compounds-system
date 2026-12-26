const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const userValidation = require('../validations/user.validation');
const userController = require('../controllers/user.controller');
const restrictMiddleware = require('../middlewares/restrict.middleware');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth());

router.post(
  '/',
  can(PERMISSIONS.USERS_MANAGE),
  validate(userValidation.createUser),
  restrictMiddleware.restrictAssignableRoleOnCreate,
  userController.createUser,
);

router.get(
  '/',
  can(PERMISSIONS.USERS_VIEW),
  validate(userValidation.getUsers),
  userController.getUsers,
);

router.post(
  '/:id/password-reset',
  can(PERMISSIONS.USERS_MANAGE),
  validate(userValidation.userId),
  restrictMiddleware.restrictTargetRole,
  userController.sendPasswordRecovery,
);

router.get(
  '/:id',
  can(PERMISSIONS.USERS_VIEW),
  validate(userValidation.userId),
  userController.getUser,
);

router.patch(
  '/:id',
  can(PERMISSIONS.USERS_MANAGE),
  validate(userValidation.updateUser),
  restrictMiddleware.restrictTargetRole,
  userController.updateUser,
);

router.patch(
  '/:id/disable',
  can(PERMISSIONS.USERS_MANAGE),
  validate(userValidation.disableUser),
  restrictMiddleware.restrictTargetRole,
  userController.setUserActive,
);

router.delete(
  '/:id',
  can(PERMISSIONS.USERS_MANAGE),
  validate(userValidation.userId),
  restrictMiddleware.restrictTargetRole,
  userController.deleteUser,
);

module.exports = router;
