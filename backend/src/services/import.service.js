const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const alertService = require('./alert.service');
const settingsService = require('./settings.service');
const { requireSite } = require('../utils/scope');
const { hashPassword } = require('../utils/password');
const {
  PLATE_LETTERS_PATTERN,
  splitPlateText,
  normalizeLetters,
  normalizeNumbers,
  toWesternDigits,
} = require('../utils/plate');

const UNDO_MS = 24 * 60 * 60 * 1000;
const PHONE = /^01[0125]\d{8}$/;
const COLUMNS = [
  'unitCode',
  'type',
  'ownerName',
  'ownerPhone',
  'tenantName',
  'tenantPhone',
  'plate',
  'brand',
  'colour',
];

const clean = v => (v == null ? '' : String(v).trim());
const key = v => clean(v).toLowerCase();
const phoneOf = v => {
  const p = toWesternDigits(v).replace(/[\s-]/g, '');
  return /^1[0125]\d{8}$/.test(p) ? `0${p}` : p;
};
const splitName = full => {
  const parts = clean(full).split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' ') || '-',
  };
};

const loadSite = async siteId => {
  const [units, vehicles, members, options] = await Promise.all([
    prisma.unit.findMany({ where: { siteId }, select: { code: true } }),
    prisma.vehicle.findMany({
      where: { siteId },
      select: { plateLettersNormalized: true, plateNumbersNormalized: true },
    }),
    prisma.membership.findMany({
      where: { siteId },
      select: { userId: true, role: true },
    }),
    settingsService.getOptions({ site: { id: siteId } }),
  ]);
  return {
    codes: new Set(units.map(u => key(u.code))),
    plates: new Set(
      vehicles.map(
        v => `${v.plateLettersNormalized}|${v.plateNumbersNormalized}`,
      ),
    ),
    roleOf: new Map(members.map(m => [m.userId, m.role])),
    types: options.unitTypes.values,
  };
};

const usersByPhone = async phones => {
  if (!phones.length) return new Map();
  const users = await prisma.user.findMany({
    where: { OR: [{ phone: { in: phones } }, { username: { in: phones } }] },
    select: { id: true, phone: true, username: true },
  });
  const map = new Map();
  for (const u of users) {
    map.set(u.phone, u.id);
    map.set(u.username, u.id);
  }
  return map;
};

const check = async (siteId, rawRows) => {
  const site = await loadSite(siteId);
  const rows = rawRows.map(r => {
    const row = Object.fromEntries(COLUMNS.map(c => [c, clean(r[c])]));
    row.ownerPhone = phoneOf(row.ownerPhone);
    row.tenantPhone = phoneOf(row.tenantPhone);
    return row;
  });
  const phones = rows
    .flatMap(r => [r.ownerPhone, r.tenantPhone])
    .filter(p => PHONE.test(p));
  const known = await usersByPhone([...new Set(phones)]);
  const seenCodes = new Map();
  const seenPlates = new Map();
  const newPeople = new Map();

  const person = (problems, name, phone, role, label) => {
    if (!name && !phone) return null;
    if (!PHONE.test(phone)) {
      problems.push(
        phone ? `${label}_PHONE_INVALID` : `${label}_PHONE_MISSING`,
      );
      return null;
    }
    const userId = known.get(phone);
    if (userId) {
      const here = site.roleOf.get(userId);
      if (here && here !== role) {
        problems.push(`${label}_PHONE_OTHER_ROLE`);
        return null;
      }
      return here ? 'LINKED' : 'LINKED_NEW_HERE';
    }
    const earlier = newPeople.get(phone);
    if (earlier && earlier !== role) {
      problems.push(`${label}_PHONE_OTHER_ROLE`);
      return null;
    }
    if (!earlier && !name) {
      problems.push(`${label}_NAME_MISSING`);
      return null;
    }
    return earlier ? 'LINKED' : 'NEW';
  };

  const results = rows.map((r, i) => {
    const out = { row: Number(rawRows[i].row) || i + 2, ...r, problems: [] };
    if (!r.unitCode) {
      out.problems.push('UNIT_CODE_EMPTY');
      return { ...out, result: 'ERROR' };
    }
    if (site.codes.has(key(r.unitCode)))
      return { ...out, result: 'SKIP', why: 'EXISTS' };
    if (seenCodes.has(key(r.unitCode))) {
      return {
        ...out,
        result: 'SKIP',
        why: 'DUPLICATE',
        firstRow: seenCodes.get(key(r.unitCode)),
      };
    }
    seenCodes.set(key(r.unitCode), out.row);

    const type = site.types.find(t => key(t) === key(r.type));
    if (!r.type) out.problems.push('TYPE_MISSING');
    else if (!type) out.problems.push('TYPE_UNKNOWN');
    else out.type = type;

    out.owner = person(
      out.problems,
      r.ownerName,
      r.ownerPhone,
      'OWNER',
      'OWNER',
    );
    out.tenant = person(
      out.problems,
      r.tenantName,
      r.tenantPhone,
      'TENANT',
      'TENANT',
    );
    if (r.ownerPhone && r.ownerPhone === r.tenantPhone)
      out.problems.push('TENANT_IS_OWNER');

    if (r.plate) {
      const { letters, numbers } = splitPlateText(r.plate);
      const plateKey = `${normalizeLetters(letters)}|${normalizeNumbers(numbers)}`;
      if (
        !PLATE_LETTERS_PATTERN.test(letters) ||
        !numbers ||
        numbers.length > 4
      )
        out.problems.push('PLATE_INVALID');
      else if (site.plates.has(plateKey)) out.problems.push('PLATE_USED');
      else if (seenPlates.has(plateKey)) out.problems.push('PLATE_TWICE');
      if (!r.ownerPhone) out.problems.push('PLATE_NEEDS_OWNER');
      if (!r.brand) out.problems.push('BRAND_MISSING');
      seenPlates.set(plateKey, out.row);
      out.plateLetters = letters;
      out.plateNumbers = numbers;
    }
    if (out.problems.length) return { ...out, result: 'ERROR' };
    if (out.owner === 'NEW') newPeople.set(r.ownerPhone, 'OWNER');
    if (out.tenant === 'NEW') newPeople.set(r.tenantPhone, 'TENANT');
    return { ...out, result: 'ADD' };
  });

  const count = test => results.filter(test).length;
  return {
    rows: results,
    summary: {
      total: results.length,
      add: count(r => r.result === 'ADD'),
      skip: count(r => r.result === 'SKIP'),
      errors: count(r => r.result === 'ERROR'),
      newOwners: count(r => r.result === 'ADD' && r.owner === 'NEW'),
      linkedOwners: count(
        r => r.result === 'ADD' && r.owner?.startsWith('LINKED'),
      ),
      cars: count(r => r.result === 'ADD' && r.plate),
    },
  };
};

exports.preview = async (ctx, { rows }) => check(requireSite(ctx), rows);

exports.commit = async (ctx, { fileName, rows }, req) => {
  const siteId = requireSite(ctx);
  const checked = await check(siteId, rows);
  const good = checked.rows.filter(r => r.result === 'ADD');
  if (!good.length)
    throw new ApiError(400, 'There are no good rows to import.');

  const phones = good
    .flatMap(r => [r.ownerPhone, r.tenantPhone])
    .filter(Boolean);
  const known = await usersByPhone([...new Set(phones)]);
  const password = await hashPassword(crypto.randomBytes(32).toString('hex'));
  const created = {
    units: [],
    users: [],
    memberships: [],
    tenancies: [],
    vehicles: [],
  };
  const owners = new Set();
  const now = new Date();

  await prisma.$transaction(
    async tx => {
      const members = new Map(
        (
          await tx.membership.findMany({
            where: { siteId },
            select: { userId: true },
          })
        ).map(m => [m.userId, true]),
      );
      const userFor = async (name, phone, role) => {
        let userId = known.get(phone);
        if (!userId) {
          const { firstName, lastName } = splitName(name);
          const user = await tx.user.create({
            data: { firstName, lastName, username: phone, phone, password },
          });
          userId = user.id;
          known.set(phone, userId);
          created.users.push(userId);
        }
        if (!members.has(userId)) {
          const m = await tx.membership.create({
            data: { userId, siteId, role },
          });
          members.set(userId, true);
          created.memberships.push(m.id);
        }
        return userId;
      };

      for (const r of good) {
        const ownerId = r.ownerPhone
          ? await userFor(r.ownerName, r.ownerPhone, 'OWNER')
          : null;
        if (ownerId) owners.add(ownerId);
        const unit = await tx.unit.create({
          data: { siteId, code: r.unitCode, type: r.type, ownerId },
        });
        created.units.push(unit.id);
        if (r.tenantPhone) {
          const tenantId = await userFor(r.tenantName, r.tenantPhone, 'TENANT');
          const t = await tx.tenancy.create({
            data: {
              siteId,
              unitId: unit.id,
              tenantId,
              status: 'ACTIVE',
              ownerApprovedAt: now,
              confirmedAt: now,
              confirmedById: ctx.user.id,
            },
          });
          created.tenancies.push(t.id);
        }
        if (r.plate) {
          const v = await tx.vehicle.create({
            data: {
              siteId,
              plateLetters: r.plateLetters,
              plateNumbers: r.plateNumbers,
              plateLettersNormalized: normalizeLetters(r.plateLetters),
              plateNumbersNormalized: normalizeNumbers(r.plateNumbers),
              brand: r.brand,
              color: r.colour || null,
              vehicleType: 'OWNER',
              ownerId,
              status: 'APPROVED',
            },
          });
          created.vehicles.push(v.id);
        }
      }
    },
    { timeout: 120000, maxWait: 10000 },
  );

  for (const r of good) {
    if (r.brand) await settingsService.noteValue(ctx, 'carBrands', r.brand);
    if (r.colour) await settingsService.noteValue(ctx, 'carColours', r.colour);
  }

  const userName = ctx.user
    ? `${ctx.user.firstName} ${ctx.user.lastName}`.trim()
    : null;
  const batch = await prisma.importBatch.create({
    data: {
      siteId,
      userId: ctx.user?.id ?? null,
      userName,
      createdAt: new Date(),
      fileName: clean(fileName).slice(0, 200) || 'import',
      added: good.length,
      skipped: checked.summary.skip,
      errors: checked.summary.errors,
      created,
      report: checked.rows.map(({ row, unitCode, result, problems, why }) => ({
        row,
        unitCode,
        result,
        problems,
        why,
      })),
    },
  });
  await auditService.log({
    userId: ctx.user?.id,
    action: 'IMPORT_DONE',
    entity: 'ImportBatch',
    entityId: batch.id,
    details: {
      fileName: batch.fileName,
      added: batch.added,
      skipped: batch.skipped,
      errors: batch.errors,
      newPeople: created.users.length,
      cars: created.vehicles.length,
    },
    req,
  });
  alertService.notify(siteId, 'bulkImportDone', {
    key: batch.id,
    subject: `Bulk import finished: ${batch.added} units added`,
    lines: [
      `File: ${batch.fileName}`,
      `Added: ${batch.added} · Skipped: ${batch.skipped} · Errors: ${batch.errors}`,
      `By: ${userName ?? '—'}`,
    ],
    data: { type: 'IMPORT_DONE', added: batch.added },
  });
  return {
    batch: shape(batch),
    summary: { ...checked.summary, invitesSent: 0 },
  };
};

const shape = b => ({
  id: b.id,
  fileName: b.fileName,
  userName: b.userName,
  added: b.added,
  skipped: b.skipped,
  errors: b.errors,
  createdAt: b.createdAt,
  undoneAt: b.undoneAt,
  canUndo:
    !b.undoneAt && Date.now() - new Date(b.createdAt).getTime() < UNDO_MS,
});

exports.history = async ctx => {
  const siteId = requireSite(ctx);
  const rows = await prisma.importBatch.findMany({
    where: { siteId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return rows.map(shape);
};

exports.report = async (ctx, id) => {
  const siteId = requireSite(ctx);
  const b = await prisma.importBatch.findFirst({ where: { id, siteId } });
  if (!b) throw new ApiError(404, 'There is no import found with that ID.');
  return { ...shape(b), rows: b.report };
};

exports.undo = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const b = await prisma.importBatch.findFirst({ where: { id, siteId } });
  if (!b) throw new ApiError(404, 'There is no import found with that ID.');
  if (!shape(b).canUndo) {
    throw new ApiError(
      409,
      b.undoneAt
        ? 'This import was already undone.'
        : 'Undo ends 24 hours after the import.',
    );
  }
  const c = b.created;
  const kept = { memberships: 0, users: 0 };
  await prisma.$transaction(
    async tx => {
      const inSite = ids => ({ id: { in: ids }, siteId });
      await tx.vehicle.deleteMany({ where: inSite(c.vehicles) });
      await tx.tenancy.deleteMany({ where: inSite(c.tenancies) });
      await tx.unit.deleteMany({ where: inSite(c.units) });
      const memberships = await tx.membership.findMany({
        where: inSite(c.memberships),
      });
      for (const m of memberships) {
        const [cars, units, rents] = await Promise.all([
          tx.vehicle.count({ where: { siteId, ownerId: m.userId } }),
          tx.unit.count({ where: { siteId, ownerId: m.userId } }),
          tx.tenancy.count({ where: { siteId, tenantId: m.userId } }),
        ]);
        if (cars || units || rents) kept.memberships += 1;
        else await tx.membership.delete({ where: { id: m.id } });
      }
      for (const userId of c.users) {
        const [left, cars] = await Promise.all([
          tx.membership.count({ where: { userId } }),
          tx.vehicle.count({ where: { ownerId: userId } }),
        ]);
        if (left || cars) kept.users += 1;
        else await tx.user.delete({ where: { id: userId } });
      }
      await tx.importBatch.update({
        where: { id },
        data: { undoneAt: new Date(), undoneById: ctx.user?.id ?? null },
      });
    },
    { timeout: 120000, maxWait: 10000 },
  );
  await auditService.log({
    userId: ctx.user?.id,
    action: 'IMPORT_UNDONE',
    entity: 'ImportBatch',
    entityId: id,
    details: { fileName: b.fileName, units: c.units.length, kept },
    req,
  });
  return { ...shape({ ...b, undoneAt: new Date() }), kept };
};

exports.COLUMNS = COLUMNS;
