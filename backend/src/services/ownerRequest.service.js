const prisma = require('../config/prisma');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const alertService = require('./alert.service');
const notificationService = require('./notification.service');
const unitService = require('./unit.service');
const settingsService = require('./settings.service');
const vehicleService = require('./vehicle.service');
const fileService = require('./file.service');
const { requireSite } = require('../utils/scope');
const { PERMISSIONS: P } = require('../constants/permissions');
const { SITE_ROLES, DEFAULT_MAX_VEHICLES } = require('../constants/roles');

const CAR_KINDS = ['CAR_EDIT', 'CAR_REMOVE', 'MORE_CARS'];
const RESIDENTS = [SITE_ROLES.OWNER, SITE_ROLES.TENANT];
const NOT_FOUND = 'There is no request with that ID.';

const kindsFor = ctx => [
  ...(ctx.permissions.includes(P.VEHICLES_REVIEW) ? CAR_KINDS : []),
  ...(ctx.permissions.includes(P.USERS_MANAGE) ? ['PHONE_CHANGE'] : []),
  ...(ctx.permissions.includes(P.UNITS_MANAGE) ? ['MORE_PEOPLE'] : []),
];

const audit = (ctx, req, action, request, extra = {}) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'OwnerRequest',
    entityId: request.id,
    details: {
      kind: request.kind,
      vehicleId: request.vehicleId ?? undefined,
      ...extra,
    },
    req,
  });

const SUBJECTS = {
  CAR_EDIT: 'Car edit waiting for approval',
  CAR_REMOVE: 'Car removal waiting for approval',
  MORE_CARS: 'Request for more cars',
  PHONE_CHANGE: 'Phone change waiting for approval',
  MORE_PEOPLE: 'Request for more family / driver / maid places',
};

const assertPhoneFree = async (phone, userId) => {
  const taken = await prisma.user.findUnique({ where: { phone } });
  if (taken && taken.id !== userId)
    throw new ApiError(
      409,
      'This phone number is already used by another account.',
    );
};

const ownCar = async (ctx, siteId, vehicleId) => {
  const car = await prisma.vehicle.findFirst({
    where: { id: vehicleId, siteId, ownerId: ctx.user.id },
  });
  if (!car) throw new ApiError(404, 'There is no vehicle exists with that ID.');
  return car;
};

exports.create = async (
  ctx,
  { kind, vehicleId, changes, count, phone, note, unitId, household },
  req,
) => {
  const siteId = requireSite(ctx);
  if (!RESIDENTS.includes(ctx.role))
    throw new ApiError(403, 'Only owners and tenants send requests.');
  const data = { siteId, userId: ctx.user.id, kind, note: note || null };
  let car = null;
  if (kind === 'CAR_EDIT' || kind === 'CAR_REMOVE') {
    car = await ownCar(ctx, siteId, vehicleId);
    data.vehicleId = car.id;
  }
  if (kind === 'CAR_EDIT') {
    fileService.assertSiteFile(siteId, changes.licenseImage);
    fileService.assertSiteFile(siteId, changes.licenseBackImage);
    if (changes.plateLetters || changes.plateNumbers) {
      await vehicleService.checkPlate(siteId, { ...car, ...changes }, car.id);
    }
    data.details = { changes };
  }
  if (kind === 'MORE_CARS') data.details = { count };
  if (kind === 'MORE_PEOPLE') {
    if (ctx.role !== SITE_ROLES.OWNER)
      throw new ApiError(403, 'Only the owner asks for more household places.');
    const unit = await prisma.unit.findFirst({
      where: { id: unitId, siteId, ownerId: ctx.user.id },
    });
    if (!unit) throw new ApiError(404, 'There is no unit found with that ID.');
    data.details = { unitId, unitCode: unit.code, household, count };
  }
  if (kind === 'PHONE_CHANGE') {
    if (phone === ctx.user.phone)
      throw new ApiError(400, 'This is already your phone number.');
    await assertPhoneFree(phone, ctx.user.id);
    data.details = { phone };
  }
  const open = await prisma.ownerRequest.findFirst({
    where: {
      siteId,
      userId: ctx.user.id,
      kind,
      vehicleId: data.vehicleId ?? null,
      status: 'PENDING',
    },
  });
  if (open)
    throw new ApiError(
      409,
      'You already sent this request. Please wait for management.',
    );

  const request = await prisma.ownerRequest.create({ data });
  await audit(ctx, req, 'REQUEST_SENT', request);
  alertService.notify(siteId, 'approvalRequest', {
    key: request.id,
    subject: `${SUBJECTS[kind]}${car ? `: ${car.plateLetters} ${car.plateNumbers}` : ''}`,
    lines: [
      `From: ${ctx.user.firstName} ${ctx.user.lastName}`,
      ...(note ? [`Note: ${note}`] : []),
      ['PHONE_CHANGE', 'MORE_PEOPLE'].includes(kind)
        ? 'Open Owners in the panel to approve or reject it.'
        : 'Open Cars in the panel to approve or reject it.',
    ],
    data: {
      type: kind,
      by: `${ctx.user.firstName} ${ctx.user.lastName}`,
      plate: car ? `${car.plateLetters} ${car.plateNumbers}` : '',
    },
  });
  return request;
};

exports.mine = async ctx => {
  const siteId = requireSite(ctx);
  return prisma.ownerRequest.findMany({
    where: { siteId, userId: ctx.user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      vehicle: { select: { id: true, plateLetters: true, plateNumbers: true } },
    },
  });
};

exports.list = async (ctx, { status = 'PENDING' } = {}) => {
  const siteId = requireSite(ctx);
  const kinds = kindsFor(ctx);
  if (!kinds.length) return [];
  const rows = await prisma.ownerRequest.findMany({
    where: {
      siteId,
      kind: { in: kinds },
      ...(status === 'ALL' ? {} : { status }),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      user: {
        select: { id: true, firstName: true, lastName: true, phone: true },
      },
      vehicle: true,
    },
  });
  const userIds = [...new Set(rows.map(r => r.userId))];
  const [codes, members] = await Promise.all([
    unitService.unitCodesOf(siteId, userIds),
    prisma.membership.findMany({ where: { siteId, userId: { in: userIds } } }),
  ]);
  return rows.map(r => ({
    ...r,
    unitCode: codes.get(r.userId) ?? null,
    role: members.find(m => m.userId === r.userId)?.role ?? null,
  }));
};

const apply = async (ctx, request, req) => {
  const { siteId } = request;
  if (request.kind === 'CAR_EDIT' || request.kind === 'CAR_REMOVE') {
    if (!request.vehicleId)
      throw new ApiError(
        409,
        'This car was already removed. Reject the request.',
      );
    if (request.kind === 'CAR_REMOVE')
      return vehicleService.deleteVehicle(ctx, request.vehicleId, req);
    return vehicleService.updateVehicle(
      ctx,
      request.vehicleId,
      request.details.changes,
      req,
    );
  }
  if (request.kind === 'MORE_PEOPLE') {
    const unit = await prisma.unit.findFirst({
      where: { id: request.details.unitId, siteId },
    });
    if (!unit)
      throw new ApiError(
        409,
        'This unit no longer exists. Reject the request.',
      );
    const extra = { ...(unit.householdExtra ?? {}) };
    extra[request.details.household] =
      (extra[request.details.household] ?? 0) + request.details.count;
    return prisma.unit.update({
      where: { id: unit.id },
      data: { householdExtra: extra },
    });
  }
  if (request.kind === 'MORE_CARS') {
    const member = await prisma.membership.findUnique({
      where: { userId_siteId: { userId: request.userId, siteId } },
    });
    if (!member)
      throw new ApiError(
        409,
        'This person is no longer in this compound. Reject the request.',
      );
    const { carsPerUnit } = await settingsService.rulesFor(siteId);
    const max = member.maxVehicles ?? carsPerUnit ?? DEFAULT_MAX_VEHICLES;
    return prisma.membership.update({
      where: { id: member.id },
      data: { maxVehicles: max + request.details.count },
    });
  }
  await assertPhoneFree(request.details.phone, request.userId);
  return prisma.user.update({
    where: { id: request.userId },
    data: { phone: request.details.phone },
  });
};

exports.cancel = async (ctx, id, req) => {
  const siteId = requireSite(ctx);
  const request = await prisma.ownerRequest.findFirst({
    where: { id, siteId, userId: ctx.user.id },
  });
  if (!request) throw new ApiError(404, NOT_FOUND);
  const { count } = await prisma.ownerRequest.deleteMany({
    where: { id, status: 'PENDING' },
  });
  if (!count)
    throw new ApiError(409, 'Management already answered this request.');
  await audit(ctx, req, 'REQUEST_CANCELLED', request);
};

exports.decide = async (ctx, id, { approve, reason }, req) => {
  const siteId = requireSite(ctx);
  const request = await prisma.ownerRequest.findFirst({
    where: { id, siteId },
  });
  if (!request || !kindsFor(ctx).includes(request.kind))
    throw new ApiError(404, NOT_FOUND);
  if (!approve && !reason)
    throw new ApiError(400, 'Please write why the request is rejected.');
  const { count } = await prisma.ownerRequest.updateMany({
    where: { id, siteId, status: 'PENDING' },
    data: {
      status: approve ? 'APPROVED' : 'REJECTED',
      decidedById: ctx.user.id,
      decidedAt: new Date(),
      decisionNote: reason || null,
    },
  });
  if (!count) throw new ApiError(409, 'This request was already decided.');
  // read before apply: an approved removal deletes the car
  const car = request.vehicleId
    ? await prisma.vehicle.findUnique({ where: { id: request.vehicleId } })
    : null;
  if (approve) {
    try {
      await apply(ctx, request, req);
    } catch (error) {
      await prisma.ownerRequest.update({
        where: { id },
        data: {
          status: 'PENDING',
          decidedById: null,
          decidedAt: null,
          decisionNote: null,
        },
      });
      throw error;
    }
  }
  await audit(
    ctx,
    req,
    approve ? 'REQUEST_APPROVED' : 'REQUEST_REJECTED',
    request,
    reason ? { reason } : {},
  );
  await notificationService.decided(siteId, request.userId, {
    what: request.kind,
    approved: approve,
    reason: reason || null,
    subject: car ? `${car.plateLetters} ${car.plateNumbers}` : null,
  });
  return prisma.ownerRequest.findUnique({ where: { id } });
};
