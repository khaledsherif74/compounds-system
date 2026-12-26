const { PrismaClient } = require('@prisma/client');
const { normalizeLetters, normalizeNumbers } = require('../src/utils/plate');

const prisma = new PrismaClient();

async function main() {
  const vehicles = await prisma.vehicle.findMany();

  for (const vehicle of vehicles) {
    await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: {
        plateLettersNormalized: normalizeLetters(vehicle.plateLetters),
        plateNumbersNormalized: normalizeNumbers(vehicle.plateNumbers),
      },
    });
  }

  console.log('Existing vehicles normalized successfully.');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
