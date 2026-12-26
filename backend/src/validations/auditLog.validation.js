const Joi = require('joi');

exports.listLogs = {
  query: Joi.object({
    userId: Joi.string().uuid(),
    action: Joi.string().max(50),
    entity: Joi.string().max(50),
    from: Joi.date().iso(),
    to: Joi.date().iso(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(500).default(20),
  }),
};
