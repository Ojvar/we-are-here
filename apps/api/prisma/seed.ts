/**
 * Idempotent baseline seed for local, CI, and clean-database verification.
 * Registers sandbox payment providers, default tour categories, baseline plans,
 * a default commission rule, and a local platform admin.
 * It does not insert live provider credentials.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import argon2, { type HashOptions } from 'argon2';
import { PrismaClient } from '../src/generated/prisma/client.js';

const ARGON2_OPTIONS: HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

const DEFAULT_ADMIN_EMAIL = 'admin@wearehere.local';
const DEFAULT_ADMIN_PASSWORD = 'ChangeMe-Admin-Local-Only-32';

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

  await upsertPlan(prisma, {
    code: 'leader-starter',
    name: 'Leader Starter',
    description: 'Baseline tour-leader plan for local and release-candidate verification',
    audience: 'TOUR_LEADER',
    priceMinorUnits: 0n,
    sortOrder: 10,
    features: [
      { featureKey: 'max_published_tours', valueType: 'INTEGER', integerValue: 10n },
      { featureKey: 'max_group_capacity', valueType: 'INTEGER', integerValue: 50n },
      { featureKey: 'voice_calls', valueType: 'BOOLEAN', booleanValue: true },
      { featureKey: 'video_calls', valueType: 'BOOLEAN', booleanValue: true },
      { featureKey: 'ptt_calls', valueType: 'BOOLEAN', booleanValue: true },
    ],
  });
  await upsertPlan(prisma, {
    code: 'org-standard',
    name: 'Organization Standard',
    description: 'Baseline organization plan for local and release-candidate verification',
    audience: 'ORGANIZATION',
    priceMinorUnits: 0n,
    sortOrder: 20,
    features: [
      { featureKey: 'max_published_tours', valueType: 'INTEGER', integerValue: 25n },
      { featureKey: 'max_group_capacity', valueType: 'INTEGER', integerValue: 50n },
      { featureKey: 'voice_calls', valueType: 'BOOLEAN', booleanValue: true },
      { featureKey: 'video_calls', valueType: 'BOOLEAN', booleanValue: true },
      { featureKey: 'ptt_calls', valueType: 'BOOLEAN', booleanValue: true },
    ],
  });

  const existingRule = await prisma.commissionRule.findFirst({
    where: { code: 'default-tour', version: 1 },
  });
  if (!existingRule) {
    await prisma.commissionRule.create({
      data: {
        code: 'default-tour',
        version: 1,
        status: 'ACTIVE',
        percentBps: 1000,
        fixedFeeMinorUnits: 0n,
        currency: 'IRR',
        effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  } else if (existingRule.status !== 'ACTIVE') {
    await prisma.commissionRule.update({
      where: { id: existingRule.id },
      data: { status: 'ACTIVE' },
    });
  }

  await seedLocalAdmin(prisma);

  await prisma.$disconnect();
  process.stdout.write(
    'Seed complete: payment providers, tour categories, baseline plans, commission rule, and local admin are registered.\n',
  );
}

async function upsertPlan(
  prisma: PrismaClient,
  input: {
    code: string;
    name: string;
    description: string;
    audience: 'TOUR_LEADER' | 'ORGANIZATION' | 'BOTH';
    priceMinorUnits: bigint;
    sortOrder: number;
    features: Array<{
      featureKey: string;
      valueType: 'BOOLEAN' | 'INTEGER';
      integerValue?: bigint;
      booleanValue?: boolean;
    }>;
  },
): Promise<void> {
  const plan = await prisma.plan.upsert({
    where: { code: input.code },
    create: {
      code: input.code,
      name: input.name,
      description: input.description,
      audience: input.audience,
      billingInterval: 'MONTHLY',
      priceMinorUnits: input.priceMinorUnits,
      currency: 'IRR',
      status: 'ACTIVE',
      sortOrder: input.sortOrder,
    },
    update: {
      name: input.name,
      description: input.description,
      audience: input.audience,
      priceMinorUnits: input.priceMinorUnits,
      status: 'ACTIVE',
      sortOrder: input.sortOrder,
    },
  });

  for (const feature of input.features) {
    await prisma.planFeature.upsert({
      where: { planId_featureKey: { planId: plan.id, featureKey: feature.featureKey } },
      create: {
        planId: plan.id,
        featureKey: feature.featureKey,
        valueType: feature.valueType,
        ...(feature.integerValue !== undefined ? { integerValue: feature.integerValue } : {}),
        ...(feature.booleanValue !== undefined ? { booleanValue: feature.booleanValue } : {}),
      },
      update: {
        valueType: feature.valueType,
        integerValue: feature.integerValue ?? null,
        booleanValue: feature.booleanValue ?? null,
        stringValue: null,
      },
    });
  }
}

async function seedLocalAdmin(prisma: PrismaClient): Promise<void> {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const configuredPassword = process.env.SEED_ADMIN_PASSWORD;
  if (nodeEnv === 'production' && !configuredPassword) {
    process.stdout.write(
      'Skipping admin seed in production because SEED_ADMIN_PASSWORD is unset.\n',
    );
    return;
  }

  const email = (process.env.SEED_ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  const password = configuredPassword ?? DEFAULT_ADMIN_PASSWORD;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.userRole.upsert({
      where: { userId_role: { userId: existing.id, role: 'PLATFORM_ADMIN' } },
      create: { userId: existing.id, role: 'PLATFORM_ADMIN' },
      update: {},
    });
    await prisma.user.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE', emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
    });
    return;
  }

  const passwordHash = await argon2.hash(password, ARGON2_OPTIONS);
  await prisma.user.create({
    data: {
      email,
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          displayName: 'Platform Admin',
          locale: 'en',
          timezone: 'UTC',
        },
      },
      preferences: {
        create: {
          locale: 'en',
          timezone: 'UTC',
        },
      },
      roles: {
        create: [{ role: 'TOURIST' }, { role: 'PLATFORM_ADMIN' }],
      },
    },
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
