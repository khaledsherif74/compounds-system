const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const siteValidation = require('../validations/site.validation');
const siteController = require('../controllers/site.controller');
const deviceValidation = require('../validations/device.validation');
const deviceController = require('../controllers/device.controller');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth());

router.post(
  '/',
  can(PERMISSIONS.SITES_MANAGE),
  validate(siteValidation.createSite),
  siteController.createSite,
);
router.get(
  '/',
  can(PERMISSIONS.SITES_VIEW),
  validate(siteValidation.getSites),
  siteController.getSites,
);
router.get(
  '/:id',
  can(PERMISSIONS.SITES_VIEW),
  validate(siteValidation.siteById),
  siteController.getSite,
);
router.patch(
  '/:id',
  can(PERMISSIONS.SITES_MANAGE),
  validate(siteValidation.updateSite),
  siteController.updateSite,
);
router.delete(
  '/:id',
  can(PERMISSIONS.SITES_MANAGE),
  validate(siteValidation.removeSite),
  siteController.removeSite,
);
router.post(
  '/:id/members',
  can(PERMISSIONS.SITES_MANAGE),
  validate(siteValidation.linkMember),
  siteController.linkMember,
);
router.get(
  '/:id/health',
  can(PERMISSIONS.SITES_VIEW),
  validate(deviceValidation.siteHealth),
  deviceController.siteHealth,
);
router.get(
  '/:id/machines',
  can(PERMISSIONS.SITES_VIEW),
  validate(siteValidation.siteById),
  siteController.getMachines,
);
router.post(
  '/:id/machines',
  can(PERMISSIONS.DEVICES_CONTROL),
  validate(deviceValidation.createMachine),
  deviceController.createMachine,
);

module.exports = router;
