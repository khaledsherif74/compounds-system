const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const errorConverter = (err, req, res, next) => {
  let error = err;

  if (!(error instanceof ApiError)) {
    const statusCode =
      error.statusCode || (error.name === 'ValidationError' ? 400 : 500);

    let message = error.message || 'An unexpected server error occurred';
    if (error.code === 'P2002') {
      message = 'This value is already in use (unique constraint)';
    } else if (error.code === 'P2025') {
      message = 'The requested item is not found';
    }

    error = new ApiError(statusCode, message, false, err.stack);
  }

  next(error);
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let { statusCode, message } = err;

  if (config.nodeEnv === 'production' && !err.isOperational) {
    statusCode = 500;
    message = 'An internal server error occurred';
  }

  if (config.nodeEnv === 'development') {
    // eslint-disable-next-line no-console
    console.error(err);
  }

  const status = statusCode >= 400 && statusCode < 500 ? 'fail' : 'error';

  res.status(statusCode || 500).json({
    status,
    statusCode: statusCode || 500,
    message,
    ...(config.nodeEnv === 'development' && { stack: err.stack }),
  });
};

module.exports = { errorConverter, errorHandler };
