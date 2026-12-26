// Demo data inside one compound:  npm run demo -- add|remove <compound> [--yes]
// "add" again = the same demo with fresh dates. Without --yes it only shows what it would do.
const crypto = require('node:crypto');
const prisma = require('../src/config/prisma');
const { hashPassword } = require('../src/utils/password');
const { buildDemo, DEMO_ID } = require('../prisma/demoData');

const [action, subdomain, yes] = process.argv.slice(2);

const main = async () => {
  if (!['add', 'remove'].includes(action) || !subdomain)
    throw new Error('Use: npm run demo -- add|remove <compound> [--yes]');
  const site = await prisma.site.findUnique({ where: { subdomain } });
  if (!site) throw new Error(`There is no compound "${subdomain}".`);
  const staff = await prisma.membership.findMany({
    where: { siteId: site.id, role: 'MANAGER', isActive: true },
    select: { userId: true },
  });
  // nobody can sign in as a demo person: the password is random and not kept
  const password = await hashPassword(crypto.randomBytes(32).toString('hex'));
  const tables = buildDemo({ siteId: site.id, staff, password });

  const mine = { id: { startsWith: DEMO_ID } };
  const elsewhere = await prisma.unit.count({ where: { ...mine, siteId: { not: site.id } } });
  if (elsewhere) throw new Error('The demo is in another compound. Remove it there first.');

  if (action === 'add') {
    const rows = Object.fromEntries(tables);
    const [people, cars, units, gates, bans] = await Promise.all([
      prisma.user.count({ where: { phone: { in: rows.user.map(u => u.phone) }, NOT: mine } }),
      prisma.vehicle.findMany({ where: { siteId: site.id, NOT: mine } }),
      prisma.unit.count({ where: { siteId: site.id, code: { in: rows.unit.map(u => u.code) }, NOT: mine } }),
      prisma.gate.count({ where: { gateCode: { in: rows.gate.map(g => g.gateCode) }, NOT: mine } }),
      prisma.bannedPlate.count({ where: { siteId: site.id, NOT: mine } }),
    ]);
    const key = c => c.plateLettersNormalized + c.plateNumbersNormalized;
    const demoPlates = new Set(rows.vehicle.map(key));
    if (people || units || gates || cars.some(c => demoPlates.has(key(c))))
      throw new Error('A real phone, unit, gate or car already uses a demo value. Nothing was changed.');
    console.log(`real cars: ${cars.length}, real banned plates: ${bans} (not touched)`);
  }

  const old = {};
  for (const [model] of tables) old[model] = await prisma[model].count({ where: mine });
  console.table(
    Object.fromEntries(
      tables.map(([model, rows]) => [model, { remove: old[model], add: action === 'add' ? rows.length : 0 }]),
    ),
  );
  if (yes !== '--yes') return console.log(`Only a preview of "${site.name}". Add --yes to do it.`);

  await prisma.$transaction([
    ...[...tables].reverse().map(([model]) => prisma[model].deleteMany({ where: mine })),
    ...(action === 'add' ? tables.map(([model, data]) => prisma[model].createMany({ data })) : []),
  ]);
  console.log(`Done: demo data ${action === 'add' ? 'added to' : 'removed from'} "${site.name}".`);
};

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
