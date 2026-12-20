/**
 * Phase 3 seed registers sandbox payment providers if the migration insert is absent.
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

  await prisma.$disconnect();
  process.stdout.write('Phase 3 seed: sandbox payment providers are registered.\n');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
