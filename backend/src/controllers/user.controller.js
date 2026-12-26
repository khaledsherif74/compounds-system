const userService = require('../services/user.service');

exports.createUser = async (req, res) => {
  const result = await userService.createUser(req.ctx, req.body, req);
  const message =
    result.passwordRecoverySent === false
      ? 'User created, but the password recovery message could not be sent. You can resend it from the user form.'
      : 'User created successfully.';
  res.status(201).json({
    status: 'success',
    message,
    data: result.user,
    meta: { passwordRecoverySent: result.passwordRecoverySent },
  });
};

exports.getUsers = async (req, res) => {
  const result = await userService.getUsers(req.ctx, req.query);
  res.status(200).json({ status: 'success', data: result });
};

exports.getUser = async (req, res) => {
  const user = await userService.getUserById(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: user });
};

exports.updateUser = async (req, res) => {
  const user = await userService.updateUser(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: user });
};

exports.setUserActive = async (req, res) => {
  const user = await userService.setUserActive(
    req.ctx,
    req.params.id,
    req.body.isActive,
    req,
  );
  res.status(200).json({ status: 'success', data: user });
};

exports.deleteUser = async (req, res) => {
  await userService.deleteUser(req.ctx, req.params.id, req);
  res.status(204).send();
};

exports.sendPasswordRecovery = async (req, res) => {
  await userService.sendPasswordRecovery(req.ctx, req.params.id, req);
  res.status(200).json({
    status: 'success',
    message: 'Password recovery message sent successfully.',
  });
};
