const express = require('express');
const shellyController = require('../controllers/shelly.controller');
const can = require('../middlewares/permission.middleware');
const { PERMISSIONS } = require('../constants/permissions');
const auth = require('../middlewares/auth.middleware');

const router = express.Router();

router.use(auth());

router.post(
  '/turn-on',
  can(PERMISSIONS.DEVICES_CONTROL),
  shellyController.turnOn,
);
router.post(
  '/turn-off',
  can(PERMISSIONS.DEVICES_CONTROL),
  shellyController.turnOff,
);
router.post(
  '/turn-on-for-five-seconds',
  can(PERMISSIONS.DEVICES_CONTROL),
  shellyController.turnOnForFiveSeconds,
);

module.exports = router;
