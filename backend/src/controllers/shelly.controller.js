const shellyService = require('../services/shelly.service');

exports.turnOn = async (req, res) => {
  await shellyService.turnOn();
  res.status(200).send();
};

exports.turnOff = async (req, res) => {
  await shellyService.turnOff();
  res.status(200).send();
};

exports.turnOnForFiveSeconds = async (req, res) => {
  await shellyService.turnOnForFiveSeconds();
  res.status(200).send();
};

// const shellyService = require('../utils/shellyServer.service');
// const { shellyEntryId, shellyExitId } = require('../config/env');

// exports.turnOn = async (req, res) => {
//   await shellyService.turnOn(shellyExitId, 0);

//   res.status(200).send();
// };

// exports.turnOff = async (req, res) => {
//   await shellyService.turnOff(shellyExitId, 0);

//   res.status(200).send();
// };

// exports.turnOnForFiveSeconds = async (req, res) => {
//   await shellyService.turnOnForFiveSeconds(shellyEntryId, 0);

//   res.status(200).send();
// };
