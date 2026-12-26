const anprService = require('../services/anpr.service');

exports.detectPlate = async (req, res) => {
  const result = await anprService.detectPlate(req.body);
  res.status(200).json({ status: 'success', data: result });
};
