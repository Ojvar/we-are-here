/**
 * Optional local demo data for the admin console.
 * Safe to run after `pnpm db:seed`. Idempotent on demo emails and slugs.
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

const DEMO_PASSWORD = 'ChangeMe-Demo-Local-Only-32';

async function upsertUser(
  prisma: PrismaClient,
  input: {
    email: string;
    displayName: string;
    roles: Array<'TOURIST' | 'TOUR_LEADER' | 'ORGANIZATION_ADMIN' | 'SUPPORT_AGENT'>;
  },
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    return existing;
  }
  const passwordHash = await argon2.hash(DEMO_PASSWORD, ARGON2_OPTIONS);
  return prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      profile: {
        create: { displayName: input.displayName, locale: 'en', timezone: 'Asia/Tehran' },
      },
      preferences: { create: { locale: 'en', timezone: 'Asia/Tehran' } },
      roles: { create: input.roles.map((role) => ({ role })) },
    },
  });
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to seed demo data');
  }
  if ((process.env.NODE_ENV ?? 'development') === 'production') {
    throw new Error('Demo seed is refused in production');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  const leader = await upsertUser(prisma, {
    email: 'leader@wearehere.local',
    displayName: 'Niloofar Rahimi',
    roles: ['TOURIST', 'TOUR_LEADER'],
  });
  const traveler = await upsertUser(prisma, {
    email: 'traveler@wearehere.local',
    displayName: 'Arman Kazemi',
    roles: ['TOURIST'],
  });
  const orgAdmin = await upsertUser(prisma, {
    email: 'org-admin@wearehere.local',
    displayName: 'Sara Mohammadi',
    roles: ['TOURIST', 'ORGANIZATION_ADMIN'],
  });
  await upsertUser(prisma, {
    email: 'support@wearehere.local',
    displayName: 'Support Desk',
    roles: ['TOURIST', 'SUPPORT_AGENT'],
  });

  const organization = await prisma.organization.upsert({
    where: { slug: 'caspian-trails' },
    create: {
      name: 'Caspian Trails',
      slug: 'caspian-trails',
      createdByUserId: orgAdmin.id,
      verifiedAt: new Date(),
    },
    update: { name: 'Caspian Trails', status: 'ACTIVE' },
  });

  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: orgAdmin.id } },
    create: {
      organizationId: organization.id,
      userId: orgAdmin.id,
      role: 'OWNER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
    update: { role: 'OWNER', status: 'ACTIVE' },
  });
  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: leader.id } },
    create: {
      organizationId: organization.id,
      userId: leader.id,
      role: 'MEMBER',
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
    update: { status: 'ACTIVE' },
  });

  const category = await prisma.tourCategory.findUnique({ where: { slug: 'hiking' } });
  if (!category) {
    throw new Error('Run pnpm db:seed before pnpm db:seed:demo');
  }

  const tour = await prisma.tour.upsert({
    where: { slug: 'alborz-ridge-walk' },
    create: {
      categoryId: category.id,
      ownerType: 'ORGANIZATION',
      organizationId: organization.id,
      createdByUserId: leader.id,
      title: 'Alborz Ridge Walk',
      slug: 'alborz-ridge-walk',
      summary: 'A guided ridge walk above Tehran.',
      description: 'Demo tour used by the admin console.',
      status: 'PUBLISHED',
      timezone: 'Asia/Tehran',
      durationMinutes: 240,
      priceMinorUnits: 2500000n,
      currency: 'IRR',
      defaultCapacity: 12,
      meetingLatitude: 35.6892,
      meetingLongitude: 51.389,
      meetingAddress: 'Darband trailhead, Tehran',
      publishedAt: new Date(),
    },
    update: { status: 'PUBLISHED' },
  });

  const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000);
  let group = await prisma.tourGroup.findFirst({
    where: { tourId: tour.id, title: 'Friday departure' },
  });
  if (!group) {
    group = await prisma.tourGroup.create({
      data: {
        tourId: tour.id,
        title: 'Friday departure',
        status: 'OPEN',
        capacity: 12,
        timezone: 'Asia/Tehran',
        startsAt,
        endsAt,
        leaders: { create: [{ userId: leader.id, role: 'PRIMARY' }] },
      },
    });
  }

  const existingBooking = await prisma.booking.findFirst({
    where: { tourGroupId: group.id, bookerUserId: traveler.id },
  });
  if (!existingBooking) {
    const booking = await prisma.booking.create({
      data: {
        tourId: tour.id,
        tourGroupId: group.id,
        bookerUserId: traveler.id,
        status: 'CONFIRMED',
        participantCount: 1,
        amountMinorUnits: 2500000n,
        currency: 'IRR',
        idempotencyKey: `demo-booking-${traveler.id}`,
        confirmedAt: new Date(),
        participants: { create: [{ userId: traveler.id, displayName: 'Arman Kazemi' }] },
      },
    });
    await prisma.tourGroupMember.create({
      data: {
        tourGroupId: group.id,
        userId: traveler.id,
        bookingId: booking.id,
        status: 'ACTIVE',
      },
    });
    await prisma.tourGroup.update({
      where: { id: group.id },
      data: { confirmedSeats: 1 },
    });
  }

  const conversation = await prisma.chatConversation.findFirst({
    where: { tourGroupId: group.id, type: 'GROUP' },
  });
  if (!conversation) {
    const created = await prisma.chatConversation.create({
      data: {
        type: 'GROUP',
        tourGroupId: group.id,
        organizationId: organization.id,
        groupConversationKey: `group:${group.id}`,
        participants: {
          create: [{ userId: leader.id }, { userId: traveler.id }],
        },
      },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: created.id,
        senderId: leader.id,
        clientMessageId: 'demo-welcome',
        body: 'Welcome to the Alborz Ridge Walk group.',
      },
    });
  }

  const existingComplaint = await prisma.complaint.findFirst({
    where: { complainantUserId: traveler.id, tourId: tour.id },
  });
  if (!existingComplaint) {
    await prisma.complaint.create({
      data: {
        complainantUserId: traveler.id,
        targetType: 'TOUR',
        targetId: tour.id,
        tourId: tour.id,
        organizationId: organization.id,
        category: 'SAFETY',
        description: 'The meeting point signage was hard to find.',
        evidenceMediaIds: [],
        status: 'OPEN',
      },
    });
  }

  const existingNote = await prisma.supportNote.findFirst({
    where: { targetType: 'TOUR', targetId: tour.id },
  });
  if (!existingNote) {
    const admin = await prisma.user.findUnique({ where: { email: 'admin@wearehere.local' } });
    if (admin) {
      await prisma.supportNote.create({
        data: {
          authorUserId: admin.id,
          organizationId: organization.id,
          targetType: 'TOUR',
          targetId: tour.id,
          body: 'Demo note: confirm trail conditions before Friday.',
        },
      });
    }
  }

  const plan = await prisma.plan.findFirst({
    where: { status: 'ACTIVE' },
    orderBy: { sortOrder: 'asc' },
  });
  if (plan) {
    const existingSubscription = await prisma.subscription.findFirst({
      where: { organizationId: organization.id, planId: plan.id },
    });
    if (!existingSubscription) {
      await prisma.subscription.create({
        data: {
          planId: plan.id,
          subscriberType: 'ORGANIZATION',
          organizationId: organization.id,
          status: 'ACTIVE',
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          activatedAt: new Date(),
        },
      });
    }
  }

  const cash = await prisma.ledgerAccount.upsert({
    where: { code: 'demo-cash-irr' },
    create: { code: 'demo-cash-irr', name: 'Demo cash', type: 'ASSET', currency: 'IRR' },
    update: { name: 'Demo cash' },
  });
  const revenue = await prisma.ledgerAccount.upsert({
    where: { code: 'demo-tour-revenue-irr' },
    create: {
      code: 'demo-tour-revenue-irr',
      name: 'Demo tour revenue',
      type: 'REVENUE',
      currency: 'IRR',
      ownerUserId: leader.id,
    },
    update: { name: 'Demo tour revenue', ownerUserId: leader.id },
  });
  const existingJournal = await prisma.ledgerJournal.findUnique({
    where: { idempotencyKey: 'demo-booking-journal' },
  });
  if (!existingJournal) {
    await prisma.ledgerJournal.create({
      data: {
        status: 'FINALIZED',
        currency: 'IRR',
        description: 'Demo booking settlement',
        idempotencyKey: 'demo-booking-journal',
        entries: {
          create: [
            {
              accountId: cash.id,
              direction: 'DEBIT',
              amountMinorUnits: 2500000n,
              currency: 'IRR',
            },
            {
              accountId: revenue.id,
              direction: 'CREDIT',
              amountMinorUnits: 2500000n,
              currency: 'IRR',
            },
          ],
        },
      },
    });
  }

  await prisma.$disconnect();
  process.stdout.write(
    'Demo seed complete: organization, tour, booking, chat, complaint, subscription, and ledger.\n',
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown demo seed error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
