const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const newsService = require('../services/news.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
const send = (res, status, data) =>
  res.status(status).json({ status: 'success', data });
const id = Joi.object({ id: Joi.string().uuid().required() });

router.get('/', can(P.PROFILE_VIEW), async (req, res) =>
  send(res, 200, await newsService.forResident(req.ctx)),
);
router.get('/all', can(P.NEWS_MANAGE), async (req, res) =>
  send(res, 200, await newsService.list(req.ctx)),
);
router.post(
  '/',
  can(P.NEWS_MANAGE),
  validate({
    body: Joi.object({
      title: Joi.string().trim().min(3).max(150).required(),
      body: Joi.string().trim().min(3).max(5000).required(),
      siteId: Joi.string().uuid().allow(null),
    }),
  }),
  async (req, res) =>
    send(res, 201, await newsService.create(req.ctx, req.body, req)),
);
router.patch(
  '/:id',
  can(P.NEWS_MANAGE),
  validate({
    params: id,
    body: Joi.object({
      title: Joi.string().trim().min(3).max(150),
      body: Joi.string().trim().min(3).max(5000),
    }).min(1),
  }),
  async (req, res) =>
    send(
      res,
      200,
      await newsService.update(req.ctx, req.params.id, req.body, req),
    ),
);
router.delete(
  '/:id',
  can(P.NEWS_MANAGE),
  validate({ params: id }),
  async (req, res) => {
    await newsService.remove(req.ctx, req.params.id, req);
    res.status(204).end();
  },
);

module.exports = router;
