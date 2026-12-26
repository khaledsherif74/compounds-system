const sanitizeUser = user => {
  const { password, ...rest } = user;
  return rest;
};

module.exports = { sanitizeUser };
