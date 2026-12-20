/**
 * Phase 4 seed registers sandbox payment providers and default tour categories.
 * It does not insert live provider credentials, users, or commercial plan catalogs.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to seed');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  await prisma.paymentProvider.upsert({
    where: { code: 'MOCK_IR' },
    create: { code: 'MOCK_IR', market: 'IR', status: 'ACTIVE' },
    update: { status: 'ACTIVE' },
  });
  await prisma.paymentProvider.upsert({
    where: { code: 'MOCK_INTL' },
    create: { code: 'MOCK_INTL', market: 'INTL', status: 'ACTIVE' },
    update: { status: 'ACTIVE' },
  });

  const categories = [
    { slug: 'hiking', name: 'Hiking', description: 'Walking and trekking tours', sortOrder: 10 },
    {
      slug: 'cultural',
      name: 'Cultural',
      description: 'Heritage, city, and cultural tours',
      sortOrder: 20,
    },
    { slug: 'adventure', name: 'Adventure', description: 'Outdoor adventure tours', sortOrder: 30 },
  ];
  for (const category of categories) {
    await prisma.tourCategory.upsert({
      where: { slug: category.slug },
      create: category,
      update: { name: category.name, description: category.description, status: 'ACTIVE' },
    });
  }

  await prisma.$disconnect();
  process.stdout.write(
    'Phase 4 seed: sandbox payment providers and tour categories are registered.\n',
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
