const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const { requireSite } = require('../utils/scope');
const {
  DEFAULT_RULES,
  DEFAULT_GATE_RULES,
  DEFAULT_NOTIFICATIONS,
  LISTS,
  LIST_KEYS,
  defaultList,
} = require('../constants/siteSettings');

const DEFAULTS = {
  rules: DEFAULT_RULES,
  gateRules: DEFAULT_GATE_RULES,
  notifications: DEFAULT_NOTIFICATIONS,
};

const rowOf = siteId => prisma.siteSettings.findUnique({ where: { siteId } });
const sectionOf = (row, section) => ({
  ...DEFAULTS[section],
  ...(row?.[section] ?? {}),
});
const listOf = (row, key) => row?.lists?.[key] ?? defaultList(key);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const nameOf = ctx =>
  ctx.user ? `${ctx.user.firstName} ${ctx.user.lastName}`.trim() : null;

const write = (siteId, ctx, data) =>
  prisma.siteSettings.upsert({
    where: { siteId },
    create: { siteId, updatedById: ctx?.user?.id ?? null, ...data },
    update: { updatedById: ctx?.user?.id ?? null, ...data },
  });

const audit = (ctx, req, action, details) =>
  auditService.log({
    userId: ctx.user?.id,
    action,
    entity: 'Settings',
    entityId: ctx.site.id,
    details,
    req,
  });

exports.rulesFor = async siteId => sectionOf(await rowOf(siteId), 'rules');
exports.gateRulesFor = async siteId =>
  sectionOf(await rowOf(siteId), 'gateRules');
exports.notificationsFor = async siteId =>
  sectionOf(await rowOf(siteId), 'notifications');

const usage = async (siteId, key) => {
  const { model, field, where } = LISTS[key];
  const groups = await prisma[model].groupBy({
    by: [field],
    where: { siteId, ...(where ?? {}) },
    _count: { _all: true },
  });
  return groups.filter(g => g[field]);
};
const usedBy = (groups, field, value) =>
  groups
    .filter(g => same(g[field], value))
    .reduce((n, g) => n + g._count._all, 0);

const listWithUsage = async (siteId, row, key) => {
  const list = listOf(row, key);
  const groups = await usage(siteId, key);
  const { field } = LISTS[key];
  return {
    ...list,
    items: list.items.map(i => ({
      ...i,
      usedBy: usedBy(groups, field, i.value),
    })),
  };
};

exports.getSettings = async ctx => {
  const siteId = requireSite(ctx);
  const [row, gates] = await Promise.all([
    rowOf(siteId),
    prisma.gate.findMany({
      where: { siteId },
      select: { id: true, gateName: true, gateCode: true, isActive: true },
    }),
  ]);
  const lists = {};
  for (const key of LIST_KEYS)
    lists[key] = await listWithUsage(siteId, row, key);
  return {
    rules: sectionOf(row, 'rules'),
    gateRules: sectionOf(row, 'gateRules'),
    notifications: sectionOf(row, 'notifications'),
    lists,
    gates,
    updatedAt: row?.updatedAt ?? null,
  };
};

const changedKeys = (before, after) =>
  Object.keys(after).filter(
    k => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  );

exports.saveSection = async (ctx, section, value, req) => {
  const siteId = requireSite(ctx);
  if (section === 'gateRules') {
    const ids = new Set(
      (
        await prisma.gate.findMany({ where: { siteId }, select: { id: true } })
      ).map(g => g.id),
    );
    if (value.rules.some(r => !ids.has(r.gateId))) {
      throw new ApiError(
        400,
        'A rule points to a gate that is not in this compound.',
      );
    }
  }
  const row = await rowOf(siteId);
  const before = sectionOf(row, section);
  const after = { ...before, ...value };
  await write(siteId, ctx, { [section]: after });
  await audit(ctx, req, 'SETTINGS_CHANGED', {
    section,
    changed: changedKeys(before, after),
  });
  return after;
};

exports.saveList = async (ctx, key, body, req) => {
  const siteId = requireSite(ctx);
  const row = await rowOf(siteId);
  const current = await listWithUsage(siteId, row, key);
  const values = body.items.map(i => i.value.trim());
  if (values.some((v, i) => values.findIndex(w => same(v, w)) !== i)) {
    throw new ApiError(
      400,
      'The list has the same item twice. Merge them instead.',
    );
  }
  const removed = current.items.filter(
    old => !values.some(v => same(v, old.value)),
  );
  const inUse = removed.find(i => i.usedBy > 0);
  if (inUse) {
    throw new ApiError(
      409,
      `"${inUse.value}" is in use (${inUse.usedBy}). Hide it or merge it instead.`,
    );
  }
  const items = body.items.map(({ value, hidden }) => {
    const old = current.items.find(i => same(i.value, value));
    const kept = old
      ? { source: old.source, addedBy: old.addedBy }
      : { source: 'ADDED', addedBy: nameOf(ctx) };
    return { ...kept, value: value.trim(), hidden: Boolean(hidden) };
  });
  const list = {
    items,
    showOther: body.showOther,
    autoAdd: body.autoAdd,
    ownersCanUseOther: body.ownersCanUseOther,
  };
  await write(siteId, ctx, { lists: { ...(row?.lists ?? {}), [key]: list } });
  await audit(ctx, req, 'LIST_CHANGED', {
    list: key,
    added: items
      .filter(i => !current.items.some(o => same(o.value, i.value)))
      .map(i => i.value),
    removed: removed.map(i => i.value),
  });
  return listWithUsage(siteId, await rowOf(siteId), key);
};

exports.mergeList = async (ctx, key, { from, into }, req) => {
  const siteId = requireSite(ctx);
  const row = await rowOf(siteId);
  const list = listOf(row, key);
  const target = into.trim();
  const sources = from.filter(v => !same(v, target));
  if (!sources.length)
    throw new ApiError(400, 'Pick at least one other item to merge.');
  for (const v of sources) {
    if (!list.items.some(i => same(i.value, v))) {
      throw new ApiError(404, `"${v}" is not in this list.`);
    }
  }
  const { model, field, where } = LISTS[key];
  const groups = await usage(siteId, key);
  const exact = groups
    .map(g => g[field])
    .filter(v => sources.some(s => same(s, v)));
  const keep = list.items.find(i => same(i.value, target));
  const { count } = await prisma[model].updateMany({
    where: { siteId, ...(where ?? {}), [field]: { in: exact } },
    data: { [field]: keep?.value ?? target },
  });
  const isSource = i => sources.some(s => same(s, i.value));
  const firstAt = list.items.findIndex(isSource);
  const items = list.items.flatMap((i, at) => {
    if (!isSource(i)) return [i];
    return !keep && at === firstAt
      ? [
          {
            value: target,
            source: 'ADDED',
            addedBy: nameOf(ctx),
            hidden: false,
          },
        ]
      : [];
  });
  await write(siteId, ctx, {
    lists: { ...(row?.lists ?? {}), [key]: { ...list, items } },
  });
  await audit(ctx, req, 'LIST_MERGED', {
    list: key,
    from: sources,
    into: target,
    rows: count,
  });
  return listWithUsage(siteId, await rowOf(siteId), key);
};

exports.noteValue = async (ctx, key, value) => {
  if (value == null || !String(value).trim()) return value;
  const siteId = requireSite(ctx);
  const row = await rowOf(siteId);
  const list = listOf(row, key);
  const known = list.items.find(i => same(i.value, value));
  if (known) return known.value;
  if (!list.showOther) {
    throw new ApiError(
      400,
      `"${value}" is not in the list. Pick one from the list.`,
    );
  }
  const item = {
    value: String(value).trim(),
    source: 'OTHER',
    addedBy: nameOf(ctx),
    hidden: !list.autoAdd,
  };
  await write(siteId, ctx, {
    lists: {
      ...(row?.lists ?? {}),
      [key]: { ...list, items: [...list.items, item] },
    },
  });
  return item.value;
};

exports.getOptions = async ctx => {
  const siteId = requireSite(ctx);
  const row = await rowOf(siteId);
  return Object.fromEntries(
    LIST_KEYS.map(key => {
      const list = listOf(row, key);
      return [
        key,
        {
          values: list.items.filter(i => !i.hidden).map(i => i.value),
          showOther: list.showOther,
        },
      ];
    }),
  );
};
