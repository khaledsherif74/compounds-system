const Joi = require('joi');
const { ADMIN_GRANTABLE } = require('../constants/permissions');

const LEVELS = ['OWNER', 'ENGINEER', 'SUPPORT'];
const adminPermissions = Joi.array()
  .items(Joi.string().valid(...ADMIN_GRANTABLE))
  .unique()
  .allow(null);
const memberId = Joi.object({ id: Joi.string().uuid().required() });

const createMember = {
  body: Joi.object({
    firstName: Joi.string().min(2).max(50).required(),
    lastName: Joi.string().min(2).max(50).required(),
    username: Joi.string().min(3).max(50).required(),
    phone: Joi.string().min(11).max(11).required(),
    email: Joi.string().email().allow(null, ''),
    password: Joi.string().min(8).required(),
    adminLevel: Joi.string().valid(...LEVELS).required(),
    allSites: Joi.boolean(),
    siteIds: Joi.array().items(Joi.string().uuid()).unique(),
    adminPermissions,
  }),
};

const getTeam = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};

const memberById = { params: memberId };

const updateMember = {
  params: memberId,
  body: Joi.object({
    firstName: Joi.string().min(2).max(50),
    lastName: Joi.string().min(2).max(50),
    username: Joi.string().min(3).max(50),
    phone: Joi.string().min(11).max(11),
    email: Joi.string().email().allow(null, ''),
    password: Joi.string().min(8),
    adminLevel: Joi.string().valid(...LEVELS),
    allSites: Joi.boolean(),
    siteIds: Joi.array().items(Joi.string().uuid()).unique(),
    adminPermissions,
  }).min(1),
};

const setActive = {
  params: memberId,
  body: Joi.object({ isActive: Joi.boolean().required() }),
};

module.exports = { createMember, getTeam, memberById, updateMember, setActive };
