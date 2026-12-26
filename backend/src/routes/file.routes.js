const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const fileService = require('../services/file.service');
const { KINDS } = require('../utils/storage');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();
router.use(auth());

const raw = express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  limit: '50mb',
});

router.post(
  '/',
  can(PERMISSIONS.PROFILE_VIEW),
  validate({
    query: Joi.object({
      kind: Joi.string().valid('license', 'papers', 'photo').required(),
    }),
  }),
  raw,
  async (req, res) => {
    if (
      req.query.kind !== 'photo' &&
      !req.ctx.permissions.includes(PERMISSIONS.VEHICLES_CREATE)
    ) {
      return res.status(403).json({
        status: 'fail',
        statusCode: 403,
        message: 'You do not have permission to upload this file.',
      });
    }
    if (req.query.kind === 'photo' && req.is('application/pdf')) {
      return res.status(400).json({
        status: 'fail',
        statusCode: 400,
        message: 'A profile photo must be a picture (JPG, PNG or WEBP).',
      });
    }
    const key = await fileService.saveUpload(req.ctx, req.query.kind, req.body);
    res.status(201).json({ status: 'success', data: { key } });
  },
);

router.get(
  '/:driver/:siteId/:kind/:name',
  validate({
    params: Joi.object({
      driver: Joi.string().valid('local', 'cloudinary').required(),
      siteId: Joi.string().max(64).required(),
      kind: Joi.string()
        .valid(...KINDS)
        .required(),
      name: Joi.string().max(64).required(),
    }),
  }),
  async (req, res) => {
    const { driver, siteId, kind, name } = req.params;
    const where = await fileService.locate(
      req.ctx,
      `${driver}:${siteId}/${kind}/${name}`,
    );
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('Cross-Origin-Resource-Policy', 'same-site');
    if (where.redirect) return res.redirect(302, where.redirect);
    return res.sendFile(where.path, {
      headers: { 'Content-Disposition': 'inline' },
    });
  },
);

module.exports = router;
