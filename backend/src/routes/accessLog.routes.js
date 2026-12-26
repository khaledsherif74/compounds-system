const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const accessLogValidation = require('../validations/accessLog.validation');
const accessLogController = require('../controllers/accessLog.controller');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth());

router.post(
  '/',
  can(PERMISSIONS.ACCESS_LOGS_CREATE),
  validate(accessLogValidation.createAccessLog),
  accessLogController.createAccessLog,
);

router.get(
  '/',
  can(PERMISSIONS.ACCESS_LOGS_VIEW),
  validate(accessLogValidation.listAccessLogs),
  accessLogController.getAccessLogs,
);

router.get(
  '/my',
  can(PERMISSIONS.ACCESS_LOGS_VIEW_OWN),
  validate(accessLogValidation.myAccessLogs),
  accessLogController.getMyAccessLogs,
);

router.get(
  '/:id',
  can(PERMISSIONS.ACCESS_LOGS_VIEW),
  validate({
    params: require('joi').object({
      id: require('joi').string().uuid().required(),
    }),
  }),
  accessLogController.getAccessLog,
);

module.exports = router;
