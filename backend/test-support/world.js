const path = require('node:path');
const { createFakePrisma } = require('./fakePrisma');
const { resolveAccess } = require('../src/utils/access');

const stub = (srcFile, exports) => {
  const resolved = require.resolve(path.join(__dirname, '..', 'src', srcFile));
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
  };
};

const setup = () => {
  const prisma = createFakePrisma();
  const calls = { recovery: [], shelly: [], invites: [] };

  stub('config/prisma', prisma);
  stub('config/env', {
    nodeEnv: 'test',
    shellyEntryId: 'ENTRY',
    shellyExitId: 'EXIT',
  });
  stub('utils/password', {
    hashPassword: async p => `hashed:${p}`,
    comparePassword: async (plain, hashed) => hashed === `hashed:${plain}`,
  });
  stub('utils/jwt', {
    generateToken: payload => `token-for-${payload.sub}`,
    verifyToken: t => ({ sub: t.replace('token-for-', ''), jti: 'jti' }),
    getTokenExpiryMs: () => 1000,
  });
  stub('services/passwordReset.service', {
    sendPasswordRecovery: async (...args) => {
      calls.recovery.push(args);
      return { sent: true };
    },
    sendInvite: async (...args) => {
      calls.invites.push(args);
      return { sent: true };
    },
  });
  stub('services/shelly.service', {
    turnOnForFiveSeconds: async (...args) => {
      calls.shelly.push(args);
    },
    setSwitch: async (...args) => {
      calls.shelly.push(['hold', ...args]);
    },
  });

  return { prisma, calls };
};

const PW = 'hashed:pass1234';

const seedWorld = prisma => {
  const { db } = prisma;
  const now = new Date();
  const base = { createdAt: now, isActive: true };

  db.site.push(
    {
      id: 'siteA',
      name: 'Compound A',
      subdomain: 'compounda',
      status: 'ACTIVE',
      ...base,
    },
    {
      id: 'siteB',
      name: 'Compound B',
      subdomain: 'compoundb',
      status: 'ACTIVE',
      ...base,
    },
  );

  const person = (id, extra = {}) => ({
    id,
    firstName: id,
    lastName: 'Test',
    username: id,
    phone: `0100${id.length}${db.user.length}`.padEnd(11, '0'),
    email: `${id}@x.com`,
    password: PW,
    adminLevel: null,
    allSites: false,
    ...base,
    ...extra,
  });
  db.user.push(
    person('mgrA'),
    person('supA'),
    person('ownerA'),
    person('ownerBoth'),
    person('ownerB'),
    person('mgrB'),
    person('elhelbOwner', { adminLevel: 'OWNER', allSites: true }),
    person('elhelbSupport', { adminLevel: 'SUPPORT', allSites: false }),
  );
  const m = (id, userId, siteId, role, extra = {}) => ({
    id,
    userId,
    siteId,
    role,
    maxVehicles: null,
    ...base,
    ...extra,
  });
  db.membership.push(
    m('m-mgrA', 'mgrA', 'siteA', 'MANAGER'),
    m('m-supA', 'supA', 'siteA', 'SUPERVISOR'),
    m('m-ownerA', 'ownerA', 'siteA', 'OWNER', {
      maxVehicles: 2,
    }),
    m('m-both-A', 'ownerBoth', 'siteA', 'OWNER', {
      maxVehicles: 1,
    }),
    m('m-both-B', 'ownerBoth', 'siteB', 'OWNER', {
      maxVehicles: 5,
    }),
    m('m-ownerB', 'ownerB', 'siteB', 'OWNER', {
      maxVehicles: 2,
    }),
    m('m-mgrB', 'mgrB', 'siteB', 'MANAGER'),
  );
  db.adminSiteAccess.push({ userId: 'elhelbSupport', siteId: 'siteA' });

  db.gate.push(
    {
      id: 'gateA',
      siteId: 'siteA',
      gateName: 'Main A',
      gateCode: 'GA1',
      direction: ['In', 'Out'],
      relayEntryId: 'RA-IN',
      relayExitId: 'RA-OUT',
      ...base,
    },
    {
      id: 'gateB',
      siteId: 'siteB',
      gateName: 'Main B',
      gateCode: 'GB1',
      direction: ['In'],
      relayEntryId: 'RB-IN',
      relayExitId: 'RB-OUT',
      ...base,
    },
  );

  const car = (id, siteId, ownerId, letters, numbers, extra = {}) => ({
    id,
    siteId,
    ownerId,
    plateLetters: letters,
    plateNumbers: numbers,
    plateLettersNormalized: letters.replace(/\s+/g, ''),
    plateNumbersNormalized: numbers,
    brand: 'Toyota',
    color: 'White',
    vehicleType: 'OWNER',
    status: 'APPROVED',
    ...base,
    ...extra,
  });
  db.vehicle.push(
    car('carA', 'siteA', 'ownerA', 'ا ب ج', '1234'),
    car('carB', 'siteB', 'ownerB', 'د ه و', '5678'),
    car('carBothA', 'siteA', 'ownerBoth', 'ز ح ط', '1111'),
    car('carBothB', 'siteB', 'ownerBoth', 'ك ل م', '2222'),
  );

  db.accessLog.push(
    {
      id: 'logA',
      siteId: 'siteA',
      vehicleId: 'carA',
      plateNumber: '1234',
      action: 'ENTRY',
      direction: 'GATE_IN',
      gateId: 'gateA',
      gateRaw: 'GA1',
      ...base,
    },
    {
      id: 'logB',
      siteId: 'siteB',
      vehicleId: 'carB',
      plateNumber: '5678',
      action: 'ENTRY',
      direction: 'GATE_IN',
      gateId: 'gateB',
      gateRaw: 'GB1',
      ...base,
    },
    {
      id: 'logBothA',
      siteId: 'siteA',
      vehicleId: 'carBothA',
      plateNumber: '1111',
      action: 'ENTRY',
      direction: 'GATE_IN',
      gateId: 'gateA',
      gateRaw: 'GA1',
      ...base,
    },
    {
      id: 'logBothB',
      siteId: 'siteB',
      vehicleId: 'carBothB',
      plateNumber: '2222',
      action: 'ENTRY',
      direction: 'GATE_IN',
      gateId: 'gateB',
      gateRaw: 'GB1',
      ...base,
    },
  );
  db.auditLog.push(
    { id: 'auA', siteId: 'siteA', action: 'LOGIN', ...base },
    { id: 'auB', siteId: 'siteB', action: 'LOGIN', ...base },
  );
};

const ctxFor = (prisma, userId, siteId) => {
  const { db } = prisma;
  const user = db.user.find(u => u.id === userId);
  const site = siteId ? db.site.find(s => s.id === siteId) : null;
  const found = site
    ? (db.membership.find(x => x.userId === userId && x.siteId === siteId) ??
      null)
    : null;
  const membership = found && {
    ...found,
    customRole:
      (db.siteCustomRole ?? []).find(c => c.id === found.customRoleId) ?? null,
  };
  const access = resolveAccess({
    user,
    tenant: { kind: site ? 'site' : 'admin', site },
    site,
    membership,
    adminAllowed: true,
    roleRights: Object.fromEntries(
      (db.siteRoleRights ?? [])
        .filter(r => r.siteId === siteId)
        .map(r => [r.role, r]),
    ),
  });
  if (!access.ok) throw new Error(`test ctx denied: ${access.message}`);
  return access.ctx;
};

const reqFor = ctx => ({
  ctx,
  method: 'POST',
  originalUrl: '/test',
  headers: {},
  ip: '1.2.3.4',
});

const withOwnerUnits = prisma =>
  prisma.db.unit.push(
    {
      id: 'unit-A1',
      siteId: 'siteA',
      code: 'A-1',
      type: 'Villa',
      ownerId: 'ownerA',
    },
    {
      id: 'unit-A9',
      siteId: 'siteA',
      code: 'A-9',
      type: 'Villa',
      ownerId: 'ownerBoth',
    },
    {
      id: 'unit-B9',
      siteId: 'siteB',
      code: 'B-9',
      type: 'Villa',
      ownerId: 'ownerBoth',
    },
    {
      id: 'unit-B1',
      siteId: 'siteB',
      code: 'B-1',
      type: 'Villa',
      ownerId: 'ownerB',
    },
  );

module.exports = { setup, seedWorld, withOwnerUnits, ctxFor, reqFor, stub };
