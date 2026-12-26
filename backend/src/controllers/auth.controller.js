const authService = require('../services/auth.service');
const { getTokenExpiryMs } = require('../utils/jwt');
const config = require('../config/env');
const passwordResetService = require('../services/passwordReset.service');

const cookieOptions = {
  httpOnly: true,
  secure: config.nodeEnv === 'production',
  sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
  path: '/',
};

exports.login = async (req, res) => {
  const result = await authService.login(req.body, req);
  res.cookie('token', result.token, {
    ...cookieOptions,
    maxAge: getTokenExpiryMs(result.token),
  });
  res.status(200).json({ status: 'success', data: result });
};

exports.me = async (req, res) => {
  const profile = await authService.getProfile(req.ctx);
  res.status(200).json({ status: 'success', data: profile });
};

exports.updatePassword = async (req, res) => {
  await authService.updatePassword(req.user.id, req.body);
  res
    .status(200)
    .json({ status: 'success', message: 'Password updated successfully' });
};

exports.logout = async (req, res) => {
  await authService.logout(req);
  res.clearCookie('token', cookieOptions);
  res.status(200).json({ status: 'success', message: 'Logged out' });
};

exports.resetPassword = async (req, res) => {
  await passwordResetService.resetPassword(
    req.body.token,
    req.body.newPassword,
    req,
  );
  res.status(200).json({
    status: 'success',
    message: 'Password reset successfully. You can now sign in.',
  });
};

exports.setViewMode = async (req, res) => {
  await authService.setViewMode(req.ctx, req.body.mode, req);
  res.status(200).json({ status: 'success' });
};
