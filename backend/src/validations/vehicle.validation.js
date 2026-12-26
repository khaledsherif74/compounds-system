const Joi = require('joi');
const { VEHICLE_TYPES } = require('../constants/roles');
const { PLATE_LETTERS_PATTERN, TATWEEL } = require('../utils/plate');

const DIGITS_PATTERN = /^[0-9\u0660-\u0669]+$/;

const plateLetters = Joi.string()
  .trim()
  .replace(TATWEEL, '')
  .pattern(PLATE_LETTERS_PATTERN)
  .messages({
    'string.pattern.base':
      'Only the letters used on Egyptian plates are allowed: أ ب ج د ر س ص ط ع ف ق ل م ن هـ و ى',
  });

const plateNumbers = Joi.string()
  .trim()
  .pattern(DIGITS_PATTERN)
  .messages({ 'string.pattern.base': 'Plate Numbers must be numbers only' });

const ownerVehicleBody = {
  plateLetters: plateLetters.required(),
  plateNumbers: plateNumbers.required(),
  brand: Joi.string().max(100).allow(null, ''),
  color: Joi.string().max(50).allow(null, ''),
  licenseImage: Joi.string().max(500).allow(null, ''),
  licenseBackImage: Joi.string().max(500).allow(null, ''),
};

exports.plateLetters = plateLetters;
exports.plateNumbers = plateNumbers;

exports.createVehicle = {
  body: Joi.object({
    vehicleType: Joi.string()
      .valid(...Object.values(VEHICLE_TYPES))
      .default(VEHICLE_TYPES.OWNER),
    ...ownerVehicleBody,
    ownerId: Joi.string().uuid(),
    employeeName: Joi.string().max(100),
    employeePhone: Joi.string().max(20),
    employeeType: Joi.string().max(50),
    employeeHours: Joi.string().trim().max(100).allow(null, ''),
    model: Joi.string().trim().max(50).allow(null, ''),
  }).when(
    Joi.object({
      vehicleType: Joi.valid(VEHICLE_TYPES.EMPLOYEE).required(),
    }).unknown(),
    {
      then: Joi.object({
        employeeName: Joi.string().max(100).required(),
        employeePhone: Joi.string().max(20).required(),
        employeeType: Joi.string().max(50).required(),
        ownerId: Joi.forbidden(),
      }),
    },
  ),
};

exports.getVehicles = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
  }),
};

exports.vehicleId = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
};

exports.updateVehicle = {
  params: Joi.object({
    id: Joi.string().uuid().required(),
  }),
  body: Joi.object({
    plateLetters,
    plateNumbers,
    brand: Joi.string().max(100).allow(null, ''),
    color: Joi.string().max(50).allow(null, ''),
    licenseImage: Joi.string().max(500).allow(null, ''),
    licenseBackImage: Joi.string().max(500).allow(null, ''),
    ownerId: Joi.string().uuid(),
    employeeName: Joi.string().max(100),
    employeePhone: Joi.string().max(20),
    employeeType: Joi.string().max(50),
  }).min(1),
};

exports.setAccess = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({ isBlocked: Joi.boolean(), isActive: Joi.boolean() }).min(
    1,
  ),
};

exports.setVehicleStatus = {
  params: Joi.object({ id: Joi.string().uuid().required() }),
  body: Joi.object({
    status: Joi.string().valid('PENDING', 'APPROVED', 'REJECTED').required(),
  }),
};
