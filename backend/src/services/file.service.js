const path = require('node:path');
const config = require('../config/env');
const ApiError = require('../utils/ApiError');
const { requireSite } = require('../utils/scope');
const { createStorage, parseKey } = require('../utils/storage');
const siteService = require('./site.service');

let storage = createStorage(config);
exports.setStorage = s => {
  storage = s;
};

exports.saveUpload = async (ctx, kind, buffer) =>
  storage.save({ siteId: requireSite(ctx), kind, buffer });

exports.saveForSite = (siteId, kind, buffer) =>
  storage.save({ siteId, kind, buffer });

exports.locate = async (ctx, value) => {
  const key = parseKey(value);
  if (!key) throw new ApiError(404, 'File not found.');
  if (ctx.site) {
    if (ctx.site.id !== key.siteId) throw new ApiError(404, 'File not found.');
  } else if (ctx.isSystemAdmin) {
    await siteService.getSiteById(ctx, key.siteId).catch(() => {
      throw new ApiError(404, 'File not found.');
    });
  } else {
    throw new ApiError(404, 'File not found.');
  }
  return storage.locate(value);
};

exports.assertSiteFile = (siteId, value) => {
  const text = String(value ?? '');
  if (!/^(local|cloudinary):/.test(text)) return;
  const key = parseKey(text);
  if (!key || key.siteId !== siteId) {
    throw new ApiError(400, 'This file does not belong to this compound.');
  }
};

exports.fileName = value => path.basename(parseKey(value)?.name ?? 'file');
