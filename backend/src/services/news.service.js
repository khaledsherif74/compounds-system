const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const siteService = require('./site.service');
const notificationService = require('./notification.service');
const { requireSite } = require('../utils/scope');

const READERS = ['OWNER', 'TENANT', 'HOUSEHOLD'];
const LIST_MAX = 50;

exports.forResident = async ctx => {
  const siteId = requireSite(ctx);
  if (!READERS.includes(ctx.membership?.role))
    throw new ApiError(403, 'News is for residents and their household.');
  return prisma.news.findMany({
    where: { OR: [{ siteId }, { siteId: null }] },
    orderBy: { createdAt: 'desc' },
    take: LIST_MAX,
    select: {
      id: true,
      title: true,
      body: true,
      createdAt: true,
      siteId: true,
    },
  });
};

exports.list = async ctx => {
  const ids = (await siteService.visibleSites(ctx)).map(s => s.id);
  return prisma.news.findMany({
    where: { OR: [{ siteId: { in: ids } }, { siteId: null }] },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      site: { select: { name: true } },
      author: { select: { firstName: true, lastName: true } },
    },
  });
};

const assertCanTarget = async (ctx, siteId) => {
  if (!siteId) {
    if (!ctx.user.allSites)
      throw new ApiError(
        403,
        'Only a member with every compound can post to every compound.',
      );
    return;
  }
  const sites = await siteService.visibleSites(ctx);
  if (!sites.some(s => s.id === siteId))
    throw new ApiError(404, 'There is no compound with that ID.');
};

exports.create = async (ctx, { title, body, siteId = null }, req) => {
  await assertCanTarget(ctx, siteId);
  const post = await prisma.news.create({
    data: { title, body, siteId, authorId: ctx.user.id },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'NEWS_POST',
    entity: 'News',
    entityId: post.id,
    siteId,
    details: { title, everyCompound: !siteId },
    req,
  });
  notificationService.newsPosted(siteId, title);
  return post;
};

exports.update = async (ctx, id, { title, body }, req) => {
  const post = await prisma.news.findUnique({ where: { id } });
  if (!post) throw new ApiError(404, 'There is no news post with that ID.');
  await assertCanTarget(ctx, post.siteId).catch(() => {
    throw new ApiError(404, 'There is no news post with that ID.');
  });
  const updated = await prisma.news.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(body !== undefined ? { body } : {}),
    },
  });
  await auditService.log({
    userId: ctx.user.id,
    action: 'NEWS_UPDATE',
    entity: 'News',
    entityId: id,
    siteId: post.siteId,
    details: { before: post.title, title: updated.title },
    req,
  });
  return updated;
};

exports.remove = async (ctx, id, req) => {
  const post = await prisma.news.findUnique({ where: { id } });
  if (!post) throw new ApiError(404, 'There is no news post with that ID.');
  await assertCanTarget(ctx, post.siteId).catch(() => {
    throw new ApiError(404, 'There is no news post with that ID.');
  });
  await prisma.news.delete({ where: { id } });
  await auditService.log({
    userId: ctx.user.id,
    action: 'NEWS_DELETE',
    entity: 'News',
    entityId: id,
    siteId: post.siteId,
    details: { title: post.title },
    req,
  });
};
