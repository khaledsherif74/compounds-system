const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config/env');

const generateToken = (payload, expiresIn = config.jwtExpiresIn) => {
  const jti = crypto.randomUUID();
  return jwt.sign({ ...payload, jti }, config.jwtSecret, { expiresIn });
};

const verifyToken = token => jwt.verify(token, config.jwtSecret);

const getTokenExpiryMs = token => {
  const decoded = jwt.decode(token);
  return decoded.exp * 1000 - Date.now();
};

module.exports = { generateToken, verifyToken, getTokenExpiryMs };
