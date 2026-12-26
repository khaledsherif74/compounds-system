const Joi = require('joi');

const login = {
  body: Joi.object({
    identifier: Joi.string().required(),
    password: Joi.string().required(),
  }),
};

const resetPassword = {
  body: Joi.object({
    token: Joi.string().length(64).required(),
    newPassword: Joi.string().min(8).required(),
  }),
};

const updateMe = {
  body: Joi.object({
    firstName: Joi.string().trim().min(2).max(50),
    lastName: Joi.string().trim().min(2).max(50),
    email: Joi.string().trim().email({ tlds: { allow: false } }).max(150).allow(null, ''),
    photo: Joi.string().max(500).allow(null, ''),
  }).min(1),
};

const feedback = {
  body: Joi.object({ message: Joi.string().trim().min(5).max(2000).required() }),
};

const updatePassword = {
  body: Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: Joi.string().min(8).required(),
  }),
};

const viewMode = {
  body: Joi.object({ mode: Joi.string().valid('view', 'edit').required() }),
};

module.exports = {
  viewMode,
  login,
  updatePassword,
  updateMe,
  feedback,
  resetPassword,
};
