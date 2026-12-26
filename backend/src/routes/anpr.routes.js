const express = require('express');
const validate = require('../middlewares/validate.middleware');
const anprAuth = require('../middlewares/anprAuth.middleware');
const anprValidation = require('../validations/anpr.validation');
const anprController = require('../controllers/anpr.controller');

const router = express.Router();

router.use(anprAuth({ optional: true }));

router.post(
  '/detections',
  validate(anprValidation.detectPlate),
  anprController.detectPlate,
);

module.exports = router;
