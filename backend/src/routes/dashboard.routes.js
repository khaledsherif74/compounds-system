const express = require('express');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const dashboardService = require('../services/dashboard.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

router.get(
  '/',
  can(P.DASHBOARD_VIEW),
  can(P.ACCESS_LOGS_VIEW),
  async (req, res) =>
    res
      .status(200)
      .json({
        status: 'success',
        data: await dashboardService.getDashboard(req.ctx),
      }),
);

module.exports = router;
