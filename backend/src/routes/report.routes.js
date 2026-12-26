const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const reportService = require('../services/report.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

router.get(
  '/monthly',
  can(P.REPORTS_VIEW),
  validate({
    query: Joi.object({
      month: Joi.string()
        .pattern(/^\d{4}-(0[1-9]|1[0-2])$/)
        .required(),
    }),
  }),
  async (req, res) =>
    res.status(200).json({ status: 'success', data: await reportService.monthly(req.ctx, req.query.month) }),
);

module.exports = router;
