const express = require('express');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const validate = require('../middlewares/validate.middleware');
const { PERMISSIONS } = require('../constants/permissions');
const auditLogController = require('../controllers/auditLog.controller');
const auditLogValidation = require('../validations/auditLog.validation');

const router = express.Router();
router.use(auth());
router.get(
  '/',
  can(PERMISSIONS.AUDIT_LOGS_VIEW),
  validate(auditLogValidation.listLogs),
  auditLogController.getLogs,
);
module.exports = router;
