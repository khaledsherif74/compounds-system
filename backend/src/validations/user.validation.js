const Joi = require('joi');
const { SITE_ROLES, COMPOUND_ROLE_INPUTS } = require('../constants/roles');

const createUser = {
  body: Joi.object({
    firstName: Joi.string().min(2).max(50).required(),
    lastName: Joi.string().min(2).max(50).required(),
    username: Joi.string().min(3).max(50).required(),
    phone: Joi.string().min(11).max(11).required(),
    email: Joi.string().email().allow(null, '').optional(),
    password: Joi.string().min(6).when('role', {
      is: SITE_ROLES.OWNER,
      then: Joi.forbidden(),
      otherwise: Joi.optional(),
    }),
    role: Joi.string()
      .valid(...COMPOUND_ROLE_INPUTS)
      .required(),
    unitCode: Joi.string().trim().max(10).allow(null, '').optional(),
    maxVehicles: Joi.number().integer().min(0).allow(null),
    customRoleId: Joi.string().uuid().allow(null),
  }),
};

const getUsers = {
  query: Joi.object({
    role: Joi.string().valid(...COMPOUND_ROLE_INPUTS),
    staff: Joi.boolean(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};

const userId = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
};

const updateUser = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    firstName: Joi.string().min(2).max(50),
    lastName: Joi.string().min(2).max(50),
    username: Joi.string().min(3).max(50),
    phone: Joi.string().min(11).max(11),
    email: Joi.string().email().allow(null, ''),
    role: Joi.string().valid(...COMPOUND_ROLE_INPUTS),
    maxVehicles: Joi.number().integer().min(0).allow(null),
    unitCode: Joi.string().trim().max(10),
    isActive: Joi.boolean(),
    password: Joi.string().min(6),
  }).min(1),
};

const disableUser = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    isActive: Joi.boolean().required(),
  }),
};

module.exports = { createUser, getUsers, userId, updateUser, disableUser };
