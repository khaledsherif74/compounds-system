const teamService = require('../services/team.service');

exports.createMember = async (req, res) => {
  const member = await teamService.createMember(req.ctx, req.body, req);
  res.status(201).json({ status: 'success', data: member });
};

exports.getTeam = async (req, res) => {
  const result = await teamService.getTeam(req.ctx, req.query);
  res.status(200).json({ status: 'success', data: result });
};

exports.getMember = async (req, res) => {
  const member = await teamService.getMember(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: member });
};

exports.updateMember = async (req, res) => {
  const member = await teamService.updateMember(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: member });
};

exports.setActive = async (req, res) => {
  const member = await teamService.setActive(req.ctx, req.params.id, req.body.isActive, req);
  res.status(200).json({ status: 'success', data: member });
};

exports.deleteMember = async (req, res) => {
  await teamService.deleteMember(req.ctx, req.params.id, req);
  res.status(204).send();
};
