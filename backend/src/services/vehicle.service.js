const prisma = require('../config/prisma');
const unitService = require('./unit.service');
const ApiError = require('../utils/ApiError');
const auditService = require('./audit.service');
const {
  SITE_ROLES,
  VEHICLE_TYPES,
  DEFAULT_MAX_VEHICLES,
} = require('../constants/roles');
const { PERMISSIONS } = require('../constants/permissions');
const { requireSite } = require('../utils/scope');
const { normalizeLetters, normalizeNumbers } = require('../utils/plate');
const fileService = require('./file.service');
const settingsService = require('./settings.service');
const alertService = require('./alert.service');
const notificationService = require('./notification.service');

const LIST_FIELDS = [
  ['carBrands', 'brand'],
  ['carColours', 'color'],
  ['employeeJobs', 'employeeType'],
];
const noteLists = async (ctx, data) => {
  for (const [key, field] of LIST_FIELDS) {
    if (data[field])
      data[field] = await settingsService.noteValue(ctx, key, data[field]);
  }
};

const RESIDENTS = [SITE_ROLES.OWNER, SITE_ROLES.TENANT];
const isResident = ctx => RESIDENTS.includes(ctx.role);

const PLATE_TAKEN =
  'This car is already registered with the same license plate number';

const buildNormalizedPlate = data => ({
  plateLettersNormalized: normalizeLetters(data.plateLetters),
  plateNumbersNormalized: normalizeNumbers(data.plateNumbers),
});

const ownerSelect = {
  owner: { select: { id: true, firstName: true, lastName: true, email: true } },
};

const assertPlateNotTaken = async (siteId, normalized, excludeId = null) => {
  const existing = await prisma.vehicle.findFirst({
    where: {
      siteId,
      plateLettersNormalized: normalized.plateLettersNormalized,
      plateNumbersNormalized: normalized.plateNumbersNormalized,
    },
  });
  if (existing && existing.id !== excludeId)
    throw new ApiError(409, PLATE_TAKEN);
};

const createVehicleRow = async (ctx, data) => {
  await noteLists(ctx, data);
  fileService.assertSiteFile(data.siteId, data.licenseImage);
  fileService.assertSiteFile(data.siteId, data.licenseBackImage);
  try {
    return await prisma.vehicle.create({ data });
  } catch (err) {
    if (err?.code === 'P2002') throw new ApiError(409, PLATE_TAKEN);
    throw err;
  }
};

const findVehicleOrThrow = async (siteId, id, include) => {
  const vehicle = await prisma.vehicle.findFirst({
    where: { id, siteId },
    include,
  });
  if (!vehicle)
    throw new ApiError(404, 'There is no vehicle exists with that ID.');
  return vehicle;
};

const audit = (ctx, req, action, vehicleId, extra = {}) =>
  auditService.log({
    userId: ctx.user.id,
    action,
    entity: 'Vehicle',
    entityId: vehicleId,
    details: { role: ctx.role, ...extra },
    req,
  });

const createOwnerVehicle = async (ctx, siteId, ownerId, data, req) => {
  const ownerMembership = await prisma.membership.findFirst({
    where: { userId: ownerId, siteId, role: { in: RESIDENTS } },
    include: { user: true },
  });
  if (
    !ownerMembership ||
    !ownerMembership.isActive ||
    !ownerMembership.user?.isActive
  ) {
    throw new ApiError(400, 'This owner does not exist or is inactive');
  }

  const currentVehicleCount = await prisma.vehicle.count({
    where: { ownerId, siteId, vehicleType: VEHICLE_TYPES.OWNER },
  });
  const { carsPerUnit } = await settingsService.rulesFor(siteId);
  const maxAllowed =
    ownerMembership.maxVehicles ?? carsPerUnit ?? DEFAULT_MAX_VEHICLES;
  if (currentVehicleCount >= maxAllowed) {
    throw new ApiError(
      400,
      `The maximum number of vehicles allowed has been reached (${maxAllowed})`,
    );
  }

  const normalized = buildNormalizedPlate(data);
  await assertPlateNotTaken(siteId, normalized);

  const vehicle = await createVehicleRow(ctx, {
    siteId,
    plateLetters: data.plateLetters,
    plateNumbers: data.plateNumbers,
    ...normalized,
    brand: data.brand || null,
    color: data.color || null,
    licenseImage: data.licenseImage || null,
    licenseBackImage: data.licenseBackImage || null,
    vehicleType: VEHICLE_TYPES.OWNER,
    ownerId,
    status: isResident(ctx) ? 'PENDING' : 'APPROVED',
  });

  await audit(ctx, req, 'VEHICLE_CREATE', vehicle.id);
  if (vehicle.status === 'PENDING') {
    alertService.notify(siteId, 'approvalRequest', {
      key: vehicle.id,
      subject: `New car waiting for approval: ${vehicle.plateLetters} ${vehicle.plateNumbers}`,
      lines: [
        `Car: ${vehicle.plateLetters} ${vehicle.plateNumbers} ${vehicle.brand ?? ''} ${vehicle.color ?? ''}`.trim(),
        `Added by: ${ctx.user.firstName} ${ctx.user.lastName}`,
        'Open Cars in the panel to approve or reject it.',
      ],
      data: {
        type: 'NEW_CAR',
        by: `${ctx.user.firstName} ${ctx.user.lastName}`,
        plate: `${vehicle.plateLetters} ${vehicle.plateNumbers}`,
      },
    });
  }
  return vehicle;
};

const createEmployeeVehicle = async (ctx, siteId, data, req) => {
  const normalized = buildNormalizedPlate(data);
  await assertPlateNotTaken(siteId, normalized);

  const vehicle = await createVehicleRow(ctx, {
    siteId,
    plateLetters: data.plateLetters,
    plateNumbers: data.plateNumbers,
    ...normalized,
    brand: data.brand || null,
    color: data.color || null,
    licenseImage: data.licenseImage || null,
    licenseBackImage: data.licenseBackImage || null,
    vehicleType: VEHICLE_TYPES.EMPLOYEE,
    employeeName: data.employeeName,
    employeePhone: data.employeePhone,
    employeeType: data.employeeType,
    employeeHours: data.employeeHours || null,
    model: data.model || null,
    status: 'APPROVED',
  });
  await audit(ctx, req, 'VEHICLE_CREATE', vehicle.id);
  return vehicle;
};

exports.createVehicle = async (ctx, data, req) => {
  const siteId = requireSite(ctx);

  if (data.vehicleType === VEHICLE_TYPES.EMPLOYEE) {
    if (!ctx.permissions.includes(PERMISSIONS.VEHICLES_CREATE_EMPLOYEE)) {
      throw new ApiError(
        403,
        "You don't have permission to add an employee vehicle.",
      );
    }
    return createEmployeeVehicle(ctx, siteId, data, req);
  }

  let ownerId;
  if (isResident(ctx)) {
    ownerId = ctx.user.id;
  } else {
    if (!data.ownerId) {
      throw new ApiError(
        400,
        'ownerId is required when adding a vehicle for an owner.',
      );
    }
    ownerId = data.ownerId;
  }

  return createOwnerVehicle(ctx, siteId, ownerId, data, req);
};

exports.getVehicles = async (ctx, { page = 1, limit = 20 } = {}) => {
  const siteId = requireSite(ctx);
  const where = { siteId };
  if (isResident(ctx)) where.ownerId = ctx.user.id;
  const skip = (page - 1) * limit;

  const [vehicles, total] = await Promise.all([
    prisma.vehicle.findMany({
      where,
      skip,
      take: +limit,
      orderBy: { createdAt: 'desc' },
      include: ownerSelect,
    }),
    prisma.vehicle.count({ where }),
  ]);

  const ownerIds = [...new Set(vehicles.map(v => v.ownerId).filter(Boolean))];
  const members = ownerIds.length
    ? await prisma.membership.findMany({
        where: { siteId, userId: { in: ownerIds } },
      })
    : [];
  const codes = await unitService.unitCodesOf(siteId, ownerIds);
  const withOwner = vehicles.map(v => {
    const m = members.find(x => x.userId === v.ownerId);
    return {
      ...v,
      ownerRole: m?.role ?? null,
      unitCode: codes.get(v.ownerId) ?? null,
    };
  });
  return {
    vehicles: withOwner,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

exports.checkPlate = (siteId, plate, excludeId) =>
  assertPlateNotTaken(siteId, buildNormalizedPlate(plate), excludeId);

exports.getVehiclesCount = async ctx =>
  prisma.vehicle.count({ where: { siteId: requireSite(ctx) } });

exports.getVehicleById = async (ctx, id) => {
  const vehicle = await findVehicleOrThrow(requireSite(ctx), id, ownerSelect);

  if (isResident(ctx) && vehicle.ownerId !== ctx.user.id) {
    throw new ApiError(
      403,
      "You don't have permission to perform this action.",
    );
  }

  return vehicle;
};

exports.updateVehicle = async (ctx, id, updateBody, req) => {
  const siteId = requireSite(ctx);
  const vehicle = await findVehicleOrThrow(siteId, id);

  const data = { ...updateBody };
  fileService.assertSiteFile(siteId, data.licenseImage);
  fileService.assertSiteFile(siteId, data.licenseBackImage);
  if (data.plateLetters || data.plateNumbers) {
    const normalized = buildNormalizedPlate({
      plateLetters: data.plateLetters ?? vehicle.plateLetters,
      plateNumbers: data.plateNumbers ?? vehicle.plateNumbers,
    });
    await assertPlateNotTaken(siteId, normalized, id);
    Object.assign(data, normalized);
  }
  await noteLists(ctx, data);
  const updated = await prisma.vehicle.update({ where: { id }, data });
  await audit(ctx, req, 'VEHICLE_UPDATE', vehicle.id);
  return updated;
};

exports.setVehicleStatus = async (ctx, id, status, req) => {
  const siteId = requireSite(ctx);
  const before = await findVehicleOrThrow(siteId, id);
  const updated = await prisma.vehicle.update({
    where: { id },
    data: { status },
  });
  await audit(ctx, req, 'VEHICLE_STATUS_CHANGE', id, { status });
  if (
    before.status === 'PENDING' &&
    status !== 'PENDING' &&
    before.ownerId &&
    before.vehicleType === VEHICLE_TYPES.OWNER
  ) {
    const plate =
      `${before.plateLetters ?? ''} ${before.plateNumbers ?? ''}`.trim();
    await notificationService.decided(siteId, before.ownerId, {
      what: 'NEW_CAR',
      approved: status === 'APPROVED',
      subject: plate || null,
    });
  }
  return updated;
};

exports.deleteVehicle = async (ctx, id, req) => {
  await findVehicleOrThrow(requireSite(ctx), id);
  await prisma.vehicle.delete({ where: { id } });
  await audit(ctx, req, 'VEHICLE_DELETE', id);
};

exports.setAccess = async (ctx, id, { isBlocked, isActive }, req) => {
  const before = await findVehicleOrThrow(requireSite(ctx), id);
  const data = {};
  if (isBlocked !== undefined) data.isBlocked = Boolean(isBlocked);
  if (isActive !== undefined) data.isActive = Boolean(isActive);
  if (!Object.keys(data).length) throw new ApiError(400, 'Nothing to change.');
  const updated = await prisma.vehicle.update({ where: { id }, data });
  if (data.isBlocked !== undefined) {
    await audit(
      ctx,
      req,
      data.isBlocked ? 'VEHICLE_BLOCK' : 'VEHICLE_UNBLOCK',
      id,
    );
    if (Boolean(before.isBlocked) !== data.isBlocked)
      await notificationService.carBlocked(before.siteId, before, data.isBlocked);
  }
  if (data.isActive !== undefined) {
    await audit(ctx, req, data.isActive ? 'EMPLOYEE_ON' : 'EMPLOYEE_OFF', id);
  }
  return updated;
};
