const express = require('express');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const appIdService = require('../services/appId.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

router.get('/', can(P.PROFILE_VIEW), async (req, res) =>
  res
    .status(200)
    .json({ status: 'success', data: await appIdService.mine(req.ctx) }),
);

module.exports = router;
