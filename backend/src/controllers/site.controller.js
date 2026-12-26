const siteService = require('../services/site.service');

exports.createSite = async (req, res) => {
  const result = await siteService.createSite(req.ctx, req.body, req);
  res.status(201).json({ status: 'success', data: result });
};

exports.getSites = async (req, res) => {
  const result = await siteService.getSites(req.ctx, req.query);
  res.status(200).json({ status: 'success', data: result });
};

exports.getSite = async (req, res) => {
  const site = await siteService.getSiteById(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: site });
};

exports.updateSite = async (req, res) => {
  const site = await siteService.updateSite(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: site });
};

exports.linkMember = async (req, res) => {
  const result = await siteService.linkMember(req.ctx, req.params.id, req.body, req);
  res.status(201).json({ status: 'success', data: result });
};

exports.getMachines = async (req, res) => {
  const machines = await siteService.getMachines(req.ctx, req.params.id);
  res.status(200).json({ status: 'success', data: machines });
};

exports.removeSite = async (req, res) => {
  const result = await siteService.removeSite(req.ctx, req.params.id, req.body, req);
  res.status(200).json({ status: 'success', data: result });
};
