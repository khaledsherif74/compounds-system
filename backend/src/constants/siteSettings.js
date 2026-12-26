const DEFAULT_RULES = Object.freeze({
  visitorsPerOwner: 4,
  householdPerUnit: 8,
  driversPerUnit: 1,
  maidsPerUnit: 1,
  carsPerUnit: null,
  ownerLogDays: 3,
  blockVisitorsUnpaid: true,
  householdCanInvite: false,
  carChangeNeedsApproval: true,
  employeeOutsideHoursAlert: true,
  tenantsAddHousehold: true,
  gateCallSeconds: 30,
  gateCallAction: 'DENY',
});
const GATE_CALL_ACTIONS = Object.freeze(['DENY', 'ALLOW', 'CALL_SUPERVISOR']);

const RULE_DIRECTIONS = Object.freeze(['IN', 'OUT', 'BOTH']);
const RULE_DAYS = Object.freeze(['ALL', 'SUN_THU', 'FRI_SAT', 'CUSTOM']);
const RULE_WHO = Object.freeze({
  OWNERS_TENANTS: ['OWNER', 'TENANT'],
  RESIDENTS: ['OWNER', 'TENANT'],
  EMPLOYEES: ['EMPLOYEE'],
  NOBODY: [],
});
const RULE_OTHERWISE = Object.freeze([
  'GUARD_APPROVAL',
  'SUPERVISOR_APPROVAL',
  'DENY',
  'GUARD_DECIDES',
]);
const DEFAULT_GATE_RULES = Object.freeze({
  rules: [],
  holidaysAsFriday: true,
  supervisorApprovesFromPhone: true,
});

const ALERTS = Object.freeze([
  'gateOffline',
  'unknownCarDenied',
  'blockedPlate',
  'approvalRequest',
  'employeeOutsideHours',
  'bulkImportDone',
]);
const ALERT_ROLES = Object.freeze(['ELHELB', 'MANAGER', 'SUPERVISOR']);
const DEFAULT_NOTIFICATIONS = Object.freeze({
  alerts: {
    gateOffline: { ELHELB: true, MANAGER: true, SUPERVISOR: true },
    unknownCarDenied: { ELHELB: false, MANAGER: true, SUPERVISOR: true },
    blockedPlate: { ELHELB: false, MANAGER: true, SUPERVISOR: true },
    approvalRequest: { ELHELB: false, MANAGER: true, SUPERVISOR: false },
    employeeOutsideHours: { ELHELB: false, MANAGER: false, SUPERVISOR: true },
    bulkImportDone: { ELHELB: true, MANAGER: true, SUPERVISOR: false },
  },
  channels: { push: true, whatsapp: true, email: false },
});

const LISTS = Object.freeze({
  unitTypes: {
    model: 'unit',
    field: 'type',
    builtIn: [
      'Apartment',
      'Villa',
      'Townhouse',
      'Twin house',
      'Duplex',
      'Shop',
      'Chalet',
    ],
  },
  carBrands: {
    model: 'vehicle',
    field: 'brand',
    builtIn: [
      'Toyota',
      'Hyundai',
      'Kia',
      'Nissan',
      'Chevrolet',
      'Mercedes',
      'BMW',
      'Fiat',
      'Renault',
      'Peugeot',
      'Skoda',
      'Chery',
      'MG',
      'Mitsubishi',
      'Suzuki',
      'Honda',
      'Jeep',
      'Opel',
      'Volkswagen',
    ],
  },
  carColours: {
    model: 'vehicle',
    field: 'color',
    builtIn: ['White', 'Black', 'Grey', 'Silver', 'Blue', 'Red'],
  },
  employeeJobs: {
    model: 'vehicle',
    field: 'employeeType',
    where: { vehicleType: 'EMPLOYEE' },
    builtIn: [
      'Guard',
      'Engineer',
      'Driver',
      'Gardener',
      'Cleaner',
      'Technician',
    ],
  },
});
const LIST_KEYS = Object.freeze(Object.keys(LISTS));
const DEFAULT_OTHER = Object.freeze({
  showOther: true,
  autoAdd: true,
  ownersCanUseOther: true,
});

const defaultList = key => ({
  items: LISTS[key].builtIn.map(value => ({
    value,
    source: 'BUILT_IN',
    hidden: false,
  })),
  ...DEFAULT_OTHER,
});

const SECTIONS = Object.freeze(['rules', 'gateRules', 'notifications']);

module.exports = {
  DEFAULT_RULES,
  GATE_CALL_ACTIONS,
  RULE_DIRECTIONS,
  RULE_DAYS,
  RULE_WHO,
  RULE_OTHERWISE,
  DEFAULT_GATE_RULES,
  ALERTS,
  ALERT_ROLES,
  DEFAULT_NOTIFICATIONS,
  LISTS,
  LIST_KEYS,
  defaultList,
  SECTIONS,
};
