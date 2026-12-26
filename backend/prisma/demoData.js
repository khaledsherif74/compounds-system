// Fake people, cars and gate events for showing the app. Pure: no database here (see scripts/demo.js).
const { normalizeLetters, normalizeNumbers } = require('../src/utils/plate');
const { dayInfo, clockInfo } = require('../src/utils/day');

// Every demo row starts with this, so the demo can be removed without touching real rows.
const DEMO_ID = 'de300000-';
const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS = 14;

const OWNERS = [
  'Ahmed Mansour', 'Mona Farouk', 'Karim Zaki', 'Nadia Helmy', 'Tamer Shawky', 'Heba Nassar',
  'Youssef Badr', 'Dina Kamel', 'Sherif Anwar', 'Rania Saleh', 'Hossam Gaber', 'Salma Adel',
  'Walid Ibrahim', 'Yasmin Fathy', 'Amr Soliman', 'Laila Hosny', 'Mostafa Rizk', 'Nour Hamdy',
  'Sameh Younis', 'Ghada Morsy', 'Ashraf Tawfik', 'Reem Sabry', 'Hany Lashin', 'Marwa Othman',
];
const TENANTS = ['Peter Nabil', 'Aya Mahrous', 'Fady Samir', 'Engy Wahba'];
const EMPLOYEES = [
  ['Mahmoud Sayed', 'Guard', 'Sat-Thu 07:00-19:00'],
  ['Ibrahim Eid', 'Gardener', 'Sat-Thu 08:00-16:00'],
  ['Ramadan Ali', 'Cleaner', 'Sat-Thu 07:00-15:00'],
  ['Eslam Fawzy', 'Technician', 'Sat-Thu 09:00-17:00'],
  ['Sobhy Ragab', 'Driver', 'Sat-Thu 08:00-17:00'],
  ['Nader Kamal', 'Engineer', 'Sun-Thu 09:00-17:00'],
];
const HOUSEHOLD = [
  ['Sara Hamed', 'FAMILY', 'WIFE'], ['Omar Mansour', 'FAMILY', 'SON'], ['Hala Zaki', 'FAMILY', 'DAUGHTER'],
  ['Adel Helmy', 'FAMILY', 'HUSBAND'], ['Farida Shawky', 'FAMILY', 'DAUGHTER'], ['Samir Nassar', 'FAMILY', 'FATHER'],
  ['Jana Badr', 'FAMILY', 'DAUGHTER'], ['Ali Kamel', 'FAMILY', 'SON'], ['Soad Anwar', 'FAMILY', 'MOTHER'],
  ['Gamal Hassan', 'DRIVER'], ['Reda Salem', 'DRIVER'], ['Atef Nagy', 'DRIVER'], ['Said Metwally', 'DRIVER'],
  ['Fatma Abdo', 'MAID'], ['Zeinab Ramadan', 'MAID'], ['Karima Sayed', 'MAID'],
];
const GUESTS = ['Bassem Lotfy', 'Hoda Ezzat', 'Ramy Fouad', 'Nihal Taha', 'Sherine Aziz', 'Medhat Nour', 'Aliaa Hegazy', 'Tarek Sultan'];
const DELIVERIES = ['Food delivery', 'Parcel courier', 'Supermarket delivery'];
const CARS = [
  ['Toyota', 'White'], ['Hyundai', 'Silver'], ['Kia', 'Grey'], ['Nissan', 'Black'], ['Chevrolet', 'Blue'],
  ['Mercedes', 'Black'], ['BMW', 'Grey'], ['Renault', 'Red'], ['Skoda', 'White'], ['MG', 'Blue'],
];
const LETTERS = ['س م ر', 'ط ق ل', 'ن ع د', 'ف ج ب', 'ص ر م', 'ل ن س', 'ع ط ق', 'م د ف'];

// The same numbers every run, so a refresh only moves the dates.
const randomFrom = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const plate = (letters, numbers) => ({
  plateLetters: letters,
  plateNumbers: String(numbers),
  plateLettersNormalized: normalizeLetters(letters),
  plateNumbersNormalized: normalizeNumbers(String(numbers)),
});
const plateText = car => `${car.plateLetters} ${car.plateNumbers}`;
const named = full => ({ firstName: full.split(' ')[0], lastName: full.split(' ')[1] });
const picture = label =>
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='200'%3E%3Crect width='320' height='200' fill='%23E4F4EB'/%3E%3Ctext x='160' y='108' font-size='26' text-anchor='middle' fill='%23165A3E'%3E${label}%3C/text%3E%3C/svg%3E`;

// staff: [{ userId }] managers who get the demo notifications. password: a hash nobody knows.
const buildDemo = ({ siteId, staff = [], password, now = new Date() }) => {
  const random = randomFrom(2026);
  const between = (a, b) => a + Math.floor(random() * (b - a + 1));
  const pick = list => list[between(0, list.length - 1)];
  let ids = 0;
  const id = () => `${DEMO_ID}0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`;
  let phones = 1000;
  const phone = () => `0100000${(phones += 1)}`;
  const daysAgo = n => new Date(now - n * DAY_MS);

  const person = (full, since) => {
    const p = phone();
    return { id: id(), ...named(full), username: p, phone: p, password, createdAt: since };
  };
  const owners = OWNERS.map((full, i) => person(full, daysAgo(200 - i * 5)));
  const tenants = TENANTS.map((full, i) => person(full, daysAgo(90 - i * 10)));

  // 30 units: 27 owned (three owners have two) and 3 free for the waiting owners.
  const units = Array.from({ length: 30 }, (_, i) => ({
    id: id(),
    siteId,
    code: `D${String(1 + Math.floor(i / 6)).padStart(2, '0')}-${101 + (i % 6)}`,
    type: ['Apartment', 'Apartment', 'Duplex', 'Villa', 'Townhouse'][Math.floor(i / 6)],
    ownerId: owners[i]?.id ?? owners[i - 24 < 3 ? i - 24 : -1]?.id ?? null,
    createdAt: daysAgo(200),
  }));
  const tenancies = tenants.map((t, i) => ({
    id: id(),
    siteId,
    unitId: units[10 + i].id,
    tenantId: t.id,
    status: 'ACTIVE',
    ownerApprovedAt: t.createdAt,
    confirmedAt: t.createdAt,
    createdAt: t.createdAt,
  }));

  const memberships = [
    ...owners.map((o, i) => ({
      id: id(), userId: o.id, siteId, role: 'OWNER', maxVehicles: i % 6 === 0 ? 3 : 2, createdAt: o.createdAt,
    })),
    ...tenants.map(t => ({ id: id(), userId: t.id, siteId, role: 'TENANT', createdAt: t.createdAt })),
  ];

  let cars = 0;
  const car = more => {
    const [brand, color] = CARS[cars % CARS.length];
    cars += 1;
    return {
      id: id(), siteId, ...plate(LETTERS[cars % LETTERS.length], 1200 + cars * 173),
      brand, color, status: 'APPROVED', ...more,
    };
  };
  const residents = [...owners, ...tenants, ...owners.slice(0, 6)];
  const ownerCars = residents.map((p, i) =>
    car({ ownerId: p.id, vehicleType: 'OWNER', isBlocked: i === 7, createdAt: i > 30 ? daysAgo(i - 29) : p.createdAt }),
  );
  const staffCars = EMPLOYEES.map(([employeeName, employeeType, employeeHours]) =>
    car({ employeeName, employeeType, employeeHours, employeePhone: phone(), vehicleType: 'EMPLOYEE', createdAt: daysAgo(120) }),
  );
  const waitingCars = [8, 13, 20].map((owner, i) =>
    car({
      ownerId: owners[owner].id, vehicleType: 'OWNER', status: 'PENDING',
      licenseImage: picture('Demo licence front'), licenseBackImage: picture('Demo licence back'),
      createdAt: new Date(now - (i * 7 + 2) * 60 * 60 * 1000),
    }),
  );
  const vehicles = [...ownerCars, ...staffCars, ...waitingCars];

  // Seen "in the future" so it counts as online for a year with no real device behind it.
  const machine = {
    id: id(), siteId, name: 'Demo gate PC', deviceType: 'raspberry-pi', keyHash: `demo-no-key-${siteId}`,
    lastSeenAt: daysAgo(-365), cpuTemp: 48, ramPct: 37, diskFreePct: 71, version: 'demo', createdAt: daysAgo(200),
  };
  const gates = [
    ['Demo main gate', 'DEMO-1'],
    ['Demo service gate', 'DEMO-2'],
  ].map(([gateName, gateCode]) => ({
    id: id(), siteId, machineId: machine.id, gateName, gateCode, direction: ['In', 'Out'], createdAt: daysAgo(200),
  }));

  const household = HOUSEHOLD.map(([fullName, kind, relation], i) => {
    const unit = units[i % 9];
    return {
      id: id(), siteId, unitId: unit.id, kind, fullName, relation: relation ?? null, phone: phone(),
      isChild: relation === 'DAUGHTER' && i === 6, idFront: picture('Demo ID'), status: 'ACTIVE',
      vehicleId: kind === 'DRIVER' ? ownerCars.find(c => c.ownerId === unit.ownerId).id : null,
      validUntil: kind === 'FAMILY' ? null : daysAgo(-180),
      addedById: unit.ownerId, approvedAt: daysAgo(60), createdAt: daysAgo(61),
    };
  });

  const accessLogs = [];
  const event = (createdAt, gate, out, more) => {
    if (createdAt > now) return;
    accessLogs.push({
      id: id(), siteId, gateId: gate.id, gateRaw: gate.gateCode, action: out ? 'EXIT' : 'ENTRY',
      direction: out ? 'GATE_OUT' : 'GATE_IN', method: 'PLATE', createdAt, ...more,
    });
  };
  const carEvent = (at, gate, out, c, more) =>
    event(at, gate, out, {
      vehicleId: c.id, plateNumber: plateText(c), confidence: between(88, 99) / 100, ...more,
    });
  const visitorPasses = [];

  for (let ago = DAYS - 1; ago >= 0; ago -= 1) {
    const { day, start, end } = dayInfo(daysAgo(ago));
    const weekend = [5, 6].includes(clockInfo(daysAgo(ago)).weekday);
    const at = (from, to) =>
      new Date(start.getTime() + (between(from * 60, to * 60 - 1) * 60 + between(0, 59)) * 1000);

    for (const c of ownerCars) {
      if (c.isBlocked || random() > (weekend ? 0.55 : 0.85)) continue;
      const late = random() < 0.2;
      carEvent(weekend ? at(10, 14) : at(late ? 9 : 7, late ? 12 : 9), gates[0], true, c);
      carEvent(weekend ? at(17, 23) : at(late ? 18 : 15, late ? 23 : 19), gates[0], false, c);
      if (random() < 0.15) carEvent(at(14, 15), gates[0], true, c);
    }
    if (clockInfo(daysAgo(ago)).weekday !== 5)
      for (const c of staffCars) {
        if (random() > 0.92) continue;
        carEvent(at(6, 9), gates[1], false, c);
        carEvent(at(15, 19), gates[1], true, c);
      }
    if (ago % 5 === 0)
      carEvent(at(11, 13), gates[0], false, ownerCars[7], { action: 'DENIED', reason: 'This car is blocked.' });
    for (let i = between(1, 3); i > 0; i -= 1)
      event(at(9, 22), pick(gates), false, {
        action: 'DENIED', plateNumber: `ق س ل ${between(2000, 9999)}`, confidence: between(70, 95) / 100,
        reason: 'The license plate number is not registered or the owner is not active.',
      });
    event(at(12, 16), gates[1], false, {
      method: 'MANUAL', plateNumber: '—', reason: 'Opened by hand: maintenance truck',
    });

    const slots = new Map();
    for (let i = between(4, weekend ? 10 : 7); i > 0; i -= 1) {
      const unit = units[between(0, 23)];
      const slot = (slots.get(unit.id) ?? 0) + 1;
      slots.set(unit.id, slot);
      const delivery = random() < 0.35;
      const came = at(11, 21);
      const left = new Date(came.getTime() + between(delivery ? 8 : 60, delivery ? 20 : 150) * 60_000);
      const arrived = came <= now && random() < 0.88;
      const pass = {
        id: id(), siteId, unitId: unit.id, invitedById: unit.ownerId, kind: delivery ? 'DELIVERY' : 'GUEST',
        visitorName: pick(delivery ? DELIVERIES : GUESTS), code: `demo${day}${String(ids).padStart(12, '0')}`,
        day, slot, validUntil: end, createdAt: new Date(start.getTime() + 8 * 60 * 60 * 1000 > now ? start : start.getTime() + 8 * 60 * 60 * 1000),
        arrivedAt: arrived ? came : null, arrivedGateId: arrived ? gates[0].id : null,
        leftAt: arrived && left <= now ? left : null,
      };
      visitorPasses.push(pass);
      if (!arrived) continue;
      const more = {
        method: 'QR', plateNumber: '—', visitorPassId: pass.id, reason: `Visitor ${pass.visitorName} · ${unit.code}`,
      };
      event(came, gates[0], false, more);
      event(left, gates[0], true, more);
    }
  }

  const months = [0, 1, 2].map(back => {
    const [y, m] = dayInfo(now).day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7);
  });
  const payments = months.flatMap((month, back) =>
    owners
      .filter((_, i) => (back ? i % 9 !== 4 : i % 4 !== 3))
      .map(o => ({
        id: id(), siteId, ownerId: o.id, month, amount: pick([1500, 1800, 2200]),
        paidAt: back ? new Date(`${month}-${String(between(2, 20)).padStart(2, '0')}T10:00:00Z`) : now,
      })),
  );

  const requests = [
    ['MORE_CARS', 0, { count: 1 }, 'We bought a second car.', 9],
    ['MORE_CARS', 6, { count: 1 }, null, 20],
    ['MORE_CARS', 12, { count: 1 }, null, 31],
  ].map(([kind, owner, details, note, ago]) => ({
    id: id(), siteId, userId: owners[owner].id, kind, details, note, status: 'APPROVED',
    decidedAt: daysAgo(ago - 1), createdAt: daysAgo(ago),
  }));

  // Only these and waitingCars wait for an answer.
  const signups = ['Mariam Shafik', 'Bilal Naguib', 'Nesma Ragheb'].map((full, i) => ({
    id: id(), siteId, ...named(full), phone: phone(), unitCode: units[27 + i].code, password,
    createdAt: new Date(now - (i * 5 + 1) * 60 * 60 * 1000),
  }));

  const banned = [
    { id: id(), siteId, ...plate('ر ق ص', 4040), reason: 'Demo: refused to follow the gate rules.', createdAt: daysAgo(15) },
  ];
  const news = [
    ['Swimming pool opening hours', 'The pool is open every day from 9:00 to 21:00.', 3],
    ['Water maintenance on Tuesday', 'The water will be off from 10:00 to 13:00 for maintenance.', 8],
  ].map(([title, body, ago]) => ({ id: id(), siteId, title, body, createdAt: daysAgo(ago) }));

  const blocked = accessLogs.filter(l => l.reason === 'This car is blocked.').at(-1);
  const notifications = staff.flatMap(({ userId }) => [
    ...signups.map(s => ({
      id: id(), siteId, userId, kind: 'approvalRequest', createdAt: s.createdAt,
      text: `New owner waiting for approval: ${s.firstName} ${s.lastName}`,
      data: { type: 'SIGNUP', name: `${s.firstName} ${s.lastName}`, unit: s.unitCode },
    })),
    ...waitingCars.map(c => {
      const { firstName, lastName } = owners.find(o => o.id === c.ownerId);
      return {
        id: id(), siteId, userId, kind: 'approvalRequest', createdAt: c.createdAt,
        text: `New car waiting for approval: ${plateText(c)}`,
        data: { type: 'NEW_CAR', by: `${firstName} ${lastName}`, plate: plateText(c) },
      };
    }),
    {
      id: id(), siteId, userId, kind: 'blockedPlate', createdAt: blocked.createdAt, readAt: now,
      text: `Blocked plate at ${gates[0].gateName}`,
      data: { type: 'BLOCKED_PLATE', plate: blocked.plateNumber, gate: gates[0].gateName, logId: blocked.id },
    },
  ]);

  // In the order they can be created (parents first).
  return [
    ['user', [...owners, ...tenants]], ['membership', memberships], ['unit', units], ['tenancy', tenancies],
    ['machine', [machine]], ['gate', gates], ['vehicle', vehicles], ['householdMember', household], ['visitorPass', visitorPasses],
    ['accessLog', accessLogs], ['maintenancePayment', payments], ['ownerRequest', requests],
    ['ownerSignup', signups], ['bannedPlate', banned], ['news', news], ['notification', notifications],
  ];
};

module.exports = { buildDemo, DEMO_ID };
