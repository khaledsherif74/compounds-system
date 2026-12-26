const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const vehicleValidation = require('../validations/vehicle.validation');
const vehicleController = require('../controllers/vehicle.controller');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth());

router.post(
  '/',
  can(PERMISSIONS.VEHICLES_CREATE),
  validate(vehicleValidation.createVehicle),
  vehicleController.createVehicle,
);

router.get(
  '/',
  can(PERMISSIONS.VEHICLES_VIEW),
  validate(vehicleValidation.getVehicles),
  vehicleController.getVehicles,
);

router.get(
  '/:id',
  can(PERMISSIONS.VEHICLES_VIEW),
  validate(vehicleValidation.vehicleId),
  vehicleController.getVehicle,
);

router.patch(
  '/:id',
  can(PERMISSIONS.VEHICLES_UPDATE),
  validate(vehicleValidation.updateVehicle),
  vehicleController.updateVehicle,
);

router.patch(
  '/:id/status',
  can(PERMISSIONS.VEHICLES_REVIEW),
  validate(vehicleValidation.setVehicleStatus),
  vehicleController.setVehicleStatus,
);

router.patch(
  '/:id/access',
  can(PERMISSIONS.VEHICLES_REVIEW),
  validate(vehicleValidation.setAccess),
  vehicleController.setAccess,
);

router.delete(
  '/:id',
  can(PERMISSIONS.VEHICLES_DELETE),
  validate(vehicleValidation.vehicleId),
  vehicleController.deleteVehicle,
);

module.exports = router;
