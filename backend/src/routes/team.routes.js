const express = require('express');
const validate = require('../middlewares/validate.middleware');
const auth = require('../middlewares/auth.middleware');
const can = require('../middlewares/permission.middleware');
const teamValidation = require('../validations/team.validation');
const teamController = require('../controllers/team.controller');
const { PERMISSIONS } = require('../constants/permissions');

const router = express.Router();

router.use(auth(), can(PERMISSIONS.TEAM_MANAGE));

router.post(
  '/',
  validate(teamValidation.createMember),
  teamController.createMember,
);
router.get('/', validate(teamValidation.getTeam), teamController.getTeam);
router.get(
  '/:id',
  validate(teamValidation.memberById),
  teamController.getMember,
);
router.patch(
  '/:id',
  validate(teamValidation.updateMember),
  teamController.updateMember,
);
router.patch(
  '/:id/disable',
  validate(teamValidation.setActive),
  teamController.setActive,
);
router.delete(
  '/:id',
  validate(teamValidation.memberById),
  teamController.deleteMember,
);

module.exports = router;
