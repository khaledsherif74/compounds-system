const Joi = require('joi');
const ApiError = require('../utils/ApiError');
const pick = require('../utils/pick');

const validate = schema => (req, res, next) => {
  const validSchema = pick(schema, ['params', 'query', 'body']);
  const object = Object.fromEntries(
    Object.keys(validSchema).map(key => [key, req[key] ?? {}]),
  );

  const { value, error } = Joi.compile(validSchema)
    .prefs({ errors: { label: 'key' }, abortEarly: false })
    .validate(object);

  if (error) {
    const errorMessage = error.details.map(detail => detail.message).join(', ');
    return next(new ApiError(400, errorMessage));
  }

  for (const [key, checked] of Object.entries(value)) {
    Object.defineProperty(req, key, {
      value: checked,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
  return next();
};

module.exports = validate;
