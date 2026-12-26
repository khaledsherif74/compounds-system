const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const gateValidation = require('../validations/gate.validation');
const gateController = require('../controllers/gate.controller');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth());

router.post(
  '/',
  can(PERMISSIONS.GATES_MANAGE),
  validate(gateValidation.createGate),
  gateController.createGate,
);

router.get(
  '/',
  can(PERMISSIONS.GATES_VIEW),
  validate(gateValidation.getGates),
  gateController.getGates,
);

router.get(
  '/:id',
  can(PERMISSIONS.GATES_VIEW),
  validate(gateValidation.gateId),
  gateController.getGate,
);

router.patch(
  '/:id',
  can(PERMISSIONS.GATES_MANAGE),
  validate(gateValidation.updateGate),
  gateController.updateGate,
);

router.patch(
  '/:id/toggle',
  can(PERMISSIONS.GATES_TOGGLE),
  validate(gateValidation.toggleGate),
  gateController.toggleGate,
);

router.patch(
  '/cameras/:id/toggle',
  can(PERMISSIONS.GATES_TOGGLE),
  validate(gateValidation.toggleGate),
  gateController.toggleCamera,
);

router.patch(
  '/:id/disable',
  can(PERMISSIONS.GATES_MANAGE),
  validate(gateValidation.disableGate),
  gateController.setGateActive,
);

router.post(
  '/test-open',
  can(PERMISSIONS.GATES_MANAGE),
  validate(gateValidation.testOpen),
  gateController.testOpen,
);

router.delete(
  '/:id',
  can(PERMISSIONS.GATES_DELETE),
  validate(gateValidation.gateId),
  gateController.deleteGate,
);

module.exports = router;
