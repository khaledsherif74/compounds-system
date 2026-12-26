const Joi = require('joi');
const { isValidSubdomain } = require('../utils/host');
const { COMPOUND_ROLE_INPUTS } = require('../constants/roles');

const subdomain = Joi.string()
  .trim()
  .lowercase()
  .custom((value, helpers) =>
    isValidSubdomain(value) ? value : helpers.error('any.invalid'),
  )
  .messages({
    'any.invalid':
      'Subdomain must be 3 to 30 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen, and not a reserved name.',
  });

const siteId = Joi.object({ id: Joi.string().uuid().required() });

const createSite = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    subdomain: subdomain.required(),
    manager: Joi.object({
      firstName: Joi.string().min(2).max(50).required(),
      lastName: Joi.string().min(2).max(50).required(),
      username: Joi.string().min(3).max(50).required(),
      phone: Joi.string().min(11).max(11).required(),
      email: Joi.string().email().allow(null, ''),
      password: Joi.string().min(8),
    }),
  }),
};

const getSites = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    includeArchived: Joi.boolean().default(false),
  }),
};

const removeSite = {
  params: siteId,
  body: Joi.object({
    mode: Joi.string().valid('archive', 'delete').required(),
    confirmName: Joi.when('mode', {
      is: 'delete',
      then: Joi.string().trim().required(),
      otherwise: Joi.forbidden(),
    }),
  }),
};

const siteById = { params: siteId };

const updateSite = {
  params: siteId,
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100),
    subdomain,
    status: Joi.string().valid('ACTIVE', 'SUSPENDED', 'ARCHIVED'),
  }).min(1),
};

const linkMember = {
  params: siteId,
  body: Joi.object({
    identifier: Joi.string().trim().required(),
    role: Joi.string()
      .valid(...COMPOUND_ROLE_INPUTS)
      .required(),
    unitCode: Joi.string().trim().max(10),
    maxVehicles: Joi.number().integer().min(0).allow(null),
  }),
};

module.exports = {
  removeSite,
  createSite,
  getSites,
  siteById,
  updateSite,
  linkMember,
};
