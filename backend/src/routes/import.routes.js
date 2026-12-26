const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const importService = require('../services/import.service');
const { PERMISSIONS: P } = require('../constants/permissions');

const router = express.Router();
router.use(auth());
router.use(can(P.IMPORTS_MANAGE));

const send = (res, status, data) => res.status(status).json({ status: 'success', data });
const cell = Joi.alternatives(Joi.string().allow('').max(100), Joi.number()).allow(null);
const rows = Joi.array()
  .min(1)
  .max(2000)
  .items(
    Joi.object({
      row: Joi.number().integer().min(1).required(),
      ...Object.fromEntries(importService.COLUMNS.map(c => [c, cell])),
    }),
  )
  .required();
const id = Joi.object({ id: Joi.string().uuid().required() });

router.post('/preview', validate({ body: Joi.object({ rows, fileName: Joi.string().max(200) }) }), async (req, res) =>
  send(res, 200, await importService.preview(req.ctx, req.body)),
);
router.post(
  '/',
  validate({ body: Joi.object({ rows, fileName: Joi.string().max(200).required() }) }),
  async (req, res) => send(res, 201, await importService.commit(req.ctx, req.body, req)),
);
router.get('/', async (req, res) => send(res, 200, await importService.history(req.ctx)));
router.get('/:id', validate({ params: id }), async (req, res) =>
  send(res, 200, await importService.report(req.ctx, req.params.id)),
);
router.post('/:id/undo', validate({ params: id }), async (req, res) =>
  send(res, 200, await importService.undo(req.ctx, req.params.id, req)),
);

module.exports = router;
