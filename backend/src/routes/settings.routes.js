const express = require('express');
const Joi = require('joi');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const settingsService = require('../services/settings.service');
const { PERMISSIONS: P } = require('../constants/permissions');
const S = require('../constants/siteSettings');

const router = express.Router();
router.use(auth());

const send = (res, data) => res.status(200).json({ status: 'success', data });
const count = Joi.number().integer().min(0).max(99);
const hhmm = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/);

const BODIES = {
  rules: Joi.object({
    visitorsPerOwner: count.min(1).required(),
    householdPerUnit: count.required(),
    driversPerUnit: count.required(),
    maidsPerUnit: count.required(),
    carsPerUnit: count.min(1).allow(null).required(),
    ownerLogDays: Joi.number().integer().min(1).max(365).required(),
    blockVisitorsUnpaid: Joi.boolean().required(),
    householdCanInvite: Joi.boolean().required(),
    carChangeNeedsApproval: Joi.boolean().required(),
    employeeOutsideHoursAlert: Joi.boolean().required(),
    tenantsAddHousehold: Joi.boolean().required(),
    gateCallSeconds: Joi.number().integer().min(5).max(600).required(),
    gateCallAction: Joi.string()
      .valid(...S.GATE_CALL_ACTIONS)
      .required(),
  }),
  'gate-rules': Joi.object({
    rules: Joi.array()
      .max(100)
      .items(
        Joi.object({
          id: Joi.string().max(40).required(),
          gateId: Joi.string().max(40).required(),
          direction: Joi.string()
            .valid(...S.RULE_DIRECTIONS)
            .required(),
          days: Joi.string()
            .valid(...S.RULE_DAYS)
            .required(),
          customDays: Joi.when('days', {
            is: 'CUSTOM',
            then: Joi.array()
              .items(Joi.number().integer().min(0).max(6))
              .min(1)
              .unique()
              .required(),
            otherwise: Joi.forbidden(),
          }),
          from: hhmm.required(),
          to: hhmm.required(),
          who: Joi.string()
            .valid(...Object.keys(S.RULE_WHO))
            .required(),
          otherwise: Joi.string()
            .valid(...S.RULE_OTHERWISE)
            .required(),
        }),
      )
      .required(),
    holidaysAsFriday: Joi.boolean().required(),
    supervisorApprovesFromPhone: Joi.boolean().required(),
  }),
  notifications: Joi.object({
    alerts: Joi.object(
      Object.fromEntries(
        S.ALERTS.map(a => [
          a,
          Joi.object(
            Object.fromEntries(
              S.ALERT_ROLES.map(r => [r, Joi.boolean().required()]),
            ),
          ).required(),
        ]),
      ),
    ).required(),
    channels: Joi.object({
      push: Joi.boolean().required(),
      whatsapp: Joi.boolean().required(),
      email: Joi.boolean().required(),
    }).required(),
  }),
};
const SECTION_OF = {
  rules: 'rules',
  'gate-rules': 'gateRules',
  notifications: 'notifications',
};
const listParam = Joi.object({
  list: Joi.string()
    .valid(...S.LIST_KEYS)
    .required(),
});
const value = Joi.string().trim().min(1).max(50);

router.get('/options', async (req, res) =>
  send(res, await settingsService.getOptions(req.ctx)),
);

router.get('/', can(P.SETTINGS_VIEW), async (req, res) =>
  send(res, await settingsService.getSettings(req.ctx)),
);

for (const [path, body] of Object.entries(BODIES)) {
  router.put(
    `/${path}`,
    can(P.SETTINGS_MANAGE),
    validate({ body }),
    async (req, res) =>
      send(
        res,
        await settingsService.saveSection(
          req.ctx,
          SECTION_OF[path],
          req.body,
          req,
        ),
      ),
  );
}

router.put(
  '/lists/:list',
  can(P.SETTINGS_MANAGE),
  validate({
    params: listParam,
    body: Joi.object({
      items: Joi.array()
        .max(200)
        .items(
          Joi.object({
            value: value.required(),
            hidden: Joi.boolean().default(false),
          }),
        )
        .required(),
      showOther: Joi.boolean().required(),
      autoAdd: Joi.boolean().required(),
      ownersCanUseOther: Joi.boolean().required(),
    }),
  }),
  async (req, res) =>
    send(
      res,
      await settingsService.saveList(req.ctx, req.params.list, req.body, req),
    ),
);

router.post(
  '/lists/:list/merge',
  can(P.SETTINGS_MANAGE),
  validate({
    params: listParam,
    body: Joi.object({
      from: Joi.array().items(value).min(1).max(50).required(),
      into: value.required(),
    }),
  }),
  async (req, res) =>
    send(
      res,
      await settingsService.mergeList(req.ctx, req.params.list, req.body, req),
    ),
);

module.exports = router;
