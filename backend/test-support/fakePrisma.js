const crypto = require('node:crypto');

const OPERATORS = ['in', 'notIn', 'not', 'gte', 'lte', 'gt', 'lt'];
const isPlainObject = v =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  !(v instanceof Date);
const isOperatorObject = v =>
  isPlainObject(v) && Object.keys(v).some(k => OPERATORS.includes(k));

const matches = (row, where = {}) =>
  Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return cond.some(w => matches(row, w));
    if (key === 'AND') return cond.every(w => matches(row, w));
    if (key.includes('_') && isPlainObject(cond) && !isOperatorObject(cond)) {
      return matches(row, cond);
    }
    const v = row[key];
    if (isOperatorObject(cond)) {
      if ('in' in cond && !cond.in.includes(v)) return false;
      if ('notIn' in cond && cond.notIn.includes(v)) return false;
      if ('not' in cond && v === cond.not) return false;
      if ('gte' in cond && !(v >= cond.gte)) return false;
      if ('lte' in cond && !(v <= cond.lte)) return false;
      if ('gt' in cond && !(v > cond.gt)) return false;
      if ('lt' in cond && !(v < cond.lt)) return false;
      return true;
    }
    if (cond instanceof Date) return v instanceof Date && +v === +cond;
    return v === cond;
  });

const apply = (row, data) => {
  for (const [k, v] of Object.entries(data))
    row[k] = isPlainObject(v) && 'increment' in v ? row[k] + v.increment : v;
  return row;
};

const relations = {
  membership: {
    user: { model: 'user', fk: 'userId' },
    customRole: { model: 'siteCustomRole', fk: 'customRoleId' },
  },
  vehicle: { owner: { model: 'user', fk: 'ownerId' } },
  accessLog: {
    vehicle: { model: 'vehicle', fk: 'vehicleId' },
    gate: { model: 'gate', fk: 'gateId' },
  },
  visitorPass: { unit: { model: 'unit', fk: 'unitId' } },
  auditLog: {
    user: { model: 'user', fk: 'userId' },
    site: { model: 'site', fk: 'siteId' },
  },
  unit: { owner: { model: 'user', fk: 'ownerId' } },
  householdMember: { vehicle: { model: 'vehicle', fk: 'vehicleId' }, unit: { model: 'unit', fk: 'unitId' } },
  ownerRequest: {
    user: { model: 'user', fk: 'userId' },
    vehicle: { model: 'vehicle', fk: 'vehicleId' },
  },
  news: {
    site: { model: 'site', fk: 'siteId' },
    author: { model: 'user', fk: 'authorId' },
  },
  tenancy: {
    unit: { model: 'unit', fk: 'unitId' },
    tenant: { model: 'user', fk: 'tenantId' },
  },
};
const hasMany = {
  user: {
    memberships: { model: 'membership', fk: 'userId' },
    vehicles: { model: 'vehicle', fk: 'ownerId' },
    adminAccess: { model: 'adminSiteAccess', fk: 'userId' },
  },
  site: {
    gates: { model: 'gate', fk: 'siteId' },
    memberships: { model: 'membership', fk: 'siteId' },
    vehicles: { model: 'vehicle', fk: 'siteId' },
  },
};

const DEFAULTS = {
  user: { adminLevel: null, allSites: false },
  site: { status: 'ACTIVE' },
  ownerRequest: { status: 'PENDING', vehicleId: null, details: null },
  ownerSignup: { status: 'PENDING' },
  notification: { readAt: null, data: null },
  machineCommand: { status: 'QUEUED', payload: null, output: null, sentAt: null, doneAt: null },
  householdMember: { status: 'PENDING', vehicleId: null, validUntil: null, pausedAt: null, canInvite: false, isChild: false },
};
const subInclude = opt =>
  opt === true ? undefined : (opt.include ?? opt.select);

const createFakePrisma = () => {
  const db = {};
  let seq = 0;

  const attach = (model, row, include) => {
    const out = { ...row };
    if (!include) return out;
    for (const [key, opt] of Object.entries(include)) {
      if (!opt) continue;
      if (key === '_count') {
        out._count = {};
        for (const [rel, spec] of Object.entries(opt.select)) {
          const h = hasMany[model][rel];
          out._count[rel] = db[h.model].filter(
            r =>
              r[h.fk] === row.id && (spec === true || matches(r, spec.where)),
          ).length;
        }
        continue;
      }
      const one = relations[model]?.[key];
      if (one) {
        const target = db[one.model].find(r => r.id === row[one.fk]);
        out[key] = target ? attach(one.model, target, subInclude(opt)) : null;
        continue;
      }
      const many = hasMany[model]?.[key];
      if (many) {
        out[key] = db[many.model]
          .filter(r => r[many.fk] === row.id && matches(r, opt.where || {}))
          .map(r => ({ ...r }));
      }
    }
    return out;
  };

  const makeModel = name => {
    db[name] = [];
    const find = where => db[name].find(r => matches(r, where));
    return {
      findFirst: async ({ where, include } = {}) => {
        const r = find(where);
        return r ? attach(name, r, include) : null;
      },
      findUnique: async ({ where, include } = {}) => {
        const r = find(where);
        return r ? attach(name, r, include) : null;
      },
      findMany: async ({ where, skip = 0, take, orderBy, include } = {}) => {
        let rows = db[name].filter(r => matches(r, where));
        const [field, dir] = Object.entries(orderBy ?? {})[0] ?? [];
        if (field && typeof dir === 'string') {
          const sign = dir === 'desc' ? -1 : 1;
          rows = [...rows].sort((a, b) => (a[field] > b[field] ? sign : a[field] < b[field] ? -sign : 0));
        }
        rows = rows.slice(skip, take === undefined ? undefined : skip + take);
        return rows.map(r => attach(name, r, include));
      },
      count: async ({ where } = {}) =>
        db[name].filter(r => matches(r, where)).length,
      groupBy: async ({ by, where, _count, _max, _sum } = {}) => {
        const groups = new Map();
        for (const r of db[name].filter(row => matches(row, where))) {
          const k = r[by[0]] instanceof Date ? +r[by[0]] : r[by[0]];
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(r);
        }
        return [...groups].map(([, rows]) => ({
          [by[0]]: rows[0][by[0]],
          ...(_sum
            ? {
                _sum: Object.fromEntries(
                  Object.keys(_sum).map(f => [
                    f,
                    rows.reduce((sum, r) => sum + r[f], 0),
                  ]),
                ),
              }
            : {}),
          ...(_count ? { _count: { _all: rows.length } } : {}),
          ...(_max
            ? {
                _max: Object.fromEntries(
                  Object.keys(_max).map(f => [
                    f,
                    rows.reduce(
                      (m, r) => (m == null || r[f] > m ? r[f] : m),
                      null,
                    ),
                  ]),
                ),
              }
            : {}),
        }));
      },
      create: async ({ data, include }) => {
        const { memberships, ...fields } = data;
        const row = {
          id: crypto.randomUUID(),
          createdAt: new Date(1_700_000_000_000 + seq++),
          isActive: true,
          ...(DEFAULTS[name] ?? {}),
          ...fields,
        };
        db[name].push(row);
        if (memberships?.create) {
          await api.membership.create({
            data: { ...memberships.create, userId: row.id },
          });
        }
        return attach(name, row, include);
      },
      createMany: async ({ data }) => {
        for (const d of data) {
          db[name].push({
            id: crypto.randomUUID(),
            createdAt: new Date(1_700_000_000_000 + seq++),
            ...d,
          });
        }
        return { count: data.length };
      },
      update: async ({ where, data }) => {
        const r = find(where);
        if (!r) throw new Error(`update: no ${name} row`);
        Object.assign(r, data);
        return { ...r };
      },
      upsert: async ({ where, create, update }) => {
        const r = find(where);
        if (r) {
          apply(r, { ...update, updatedAt: new Date() });
          return { ...r };
        }
        const row = { ...create, updatedAt: new Date() };
        db[name].push(row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        const rows = db[name].filter(r => matches(r, where));
        rows.forEach(r => Object.assign(r, data));
        return { count: rows.length };
      },
      delete: async ({ where }) => {
        const r = find(where);
        if (!r) throw new Error(`delete: no ${name} row`);
        db[name].splice(db[name].indexOf(r), 1);
        return { ...r };
      },
      deleteMany: async ({ where } = {}) => {
        const rows = db[name].filter(r => matches(r, where));
        rows.forEach(r => db[name].splice(db[name].indexOf(r), 1));
        return { count: rows.length };
      },
    };
  };

  const api = {};
  for (const name of [
    'site',
    'user',
    'membership',
    'adminSiteAccess',
    'gate',
    'vehicle',
    'accessLog',
    'auditLog',
    'revokedToken',
    'passwordResetToken',
    'machine',
    'camera',
    'systemError',
    'unit',
    'tenancy',
    'visitorPass',
    'siteRoleRights',
    'siteSettings',
    'importBatch',
    'siteCustomRole',
    'bannedPlate',
    'backupRun',
    'ownerRequest',
    'householdMember',
    'notification',
    'news',
    'machineCommand',
    'light',
    'lightEnergy',
    'maintenancePayment',
    'ownerInvite',
    'ownerSignup',
  ]) {
    api[name] = makeModel(name);
  }
  api.$transaction = async fn => fn(api);
  api.db = db;
  return api;
};

module.exports = { createFakePrisma, matches };
