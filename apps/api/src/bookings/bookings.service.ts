import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Booking, Payment, Prisma } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { serializeMinorUnits } from '../money/money.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { CancelBookingDto } from './dto/cancel-booking.dto.js';
import type { CheckoutBookingDto } from './dto/checkout-booking.dto.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(forwardRef(() => PaymentsService))
    private readonly payments: PaymentsService,
  ) {}

  async create(user: AuthenticatedUser, groupId: string, dto: CreateBookingDto) {
    const existing = await this.prisma.booking.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: { participants: true, payment: true },
    });
    if (existing) {
      if (existing.bookerUserId !== user.id) {
        throw new ConflictException('Idempotency key is already in use');
      }
      return this.serialize(existing);
    }

    const participantCount = dto.participants.length;
    const booking = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tour_groups WHERE id = ${groupId}::uuid FOR UPDATE`;
      const group = await tx.tourGroup.findUnique({
        where: { id: groupId },
        include: { tour: true },
      });
      if (!group) {
        throw new NotFoundException('Tour group was not found');
      }
      if (group.tour.status !== 'PUBLISHED') {
        throw new ConflictException('Bookings are only allowed for published tours');
      }
      if (group.status !== 'OPEN' && group.status !== 'FULL') {
        throw new ConflictException('This tour group is not open for booking');
      }

      const occupied = group.reservedSeats + group.confirmedSeats;
      if (occupied + participantCount > group.capacity) {
        throw new ConflictException('Tour group capacity has been reached');
      }

      const duplicate = await tx.booking.findFirst({
        where: {
          tourGroupId: groupId,
          bookerUserId: user.id,
          status: { in: ['PENDING', 'RESERVED', 'CONFIRMED'] },
        },
      });
      if (duplicate) {
        throw new ConflictException('You already have an active booking for this tour group');
      }

      const amount = group.tour.priceMinorUnits * BigInt(participantCount);
      const created = await tx.booking.create({
        data: {
          tourId: group.tourId,
          tourGroupId: group.id,
          bookerUserId: user.id,
          status: amount === 0n ? 'CONFIRMED' : 'RESERVED',
          participantCount,
          amountMinorUnits: amount,
          currency: group.tour.currency,
          idempotencyKey: dto.idempotencyKey,
          reservedAt: new Date(),
          ...(amount === 0n ? { confirmedAt: new Date() } : {}),
        },
      });

      for (const participant of dto.participants) {
        await tx.bookingParticipant.create({
          data: {
            bookingId: created.id,
            displayName: participant.displayName,
            ...(participant.email ? { email: participant.email } : {}),
            ...(participant.userId ? { userId: participant.userId } : {}),
          },
        });
      }

      if (amount === 0n) {
        await tx.tourGroup.update({
          where: { id: group.id },
          data: {
            confirmedSeats: { increment: participantCount },
            status: occupied + participantCount >= group.capacity ? 'FULL' : group.status,
          },
        });
        await this.addMember(tx, group.id, user.id, created.id);
      } else {
        await tx.tourGroup.update({
          where: { id: group.id },
          data: {
            reservedSeats: { increment: participantCount },
            status: occupied + participantCount >= group.capacity ? 'FULL' : 'OPEN',
          },
        });
      }

      await this.audit.record(
        {
          actorUserId: user.id,
          action: amount === 0n ? 'BOOKING_CONFIRMED' : 'BOOKING_RESERVED',
          resourceType: 'booking',
          resourceId: created.id,
        },
        tx,
      );

      return created;
    });

    return this.getById(user, booking.id);
  }

  async checkout(user: AuthenticatedUser, bookingId: string, dto: CheckoutBookingDto) {
    const booking = await this.requireOwnedBooking(user, bookingId);
    if (booking.status !== 'RESERVED') {
      throw new ConflictException('Only reserved paid bookings can start checkout');
    }
    if (booking.amountMinorUnits <= 0n) {
      throw new ConflictException('Free bookings do not require checkout');
    }
    return this.payments.checkoutBooking(user, booking, dto.providerCode, dto.idempotencyKey);
  }

  async confirmPaidBooking(tx: Prisma.TransactionClient, payment: Payment): Promise<void> {
    if (!payment.bookingId) {
      return;
    }
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${payment.bookingId}::uuid FOR UPDATE`;
    const booking = await tx.booking.findUnique({ where: { id: payment.bookingId } });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }
    if (booking.status === 'CONFIRMED') {
      return;
    }
    if (booking.status !== 'RESERVED') {
      throw new ConflictException('Booking is not awaiting payment confirmation');
    }

    await tx.$queryRaw`SELECT id FROM tour_groups WHERE id = ${booking.tourGroupId}::uuid FOR UPDATE`;
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });
    await tx.tourGroup.update({
      where: { id: booking.tourGroupId },
      data: {
        reservedSeats: { decrement: booking.participantCount },
        confirmedSeats: { increment: booking.participantCount },
      },
    });
    await this.addMember(tx, booking.tourGroupId, booking.bookerUserId, booking.id);
    await this.audit.record(
      {
        actorUserId: booking.bookerUserId,
        action: 'BOOKING_CONFIRMED',
        resourceType: 'booking',
        resourceId: booking.id,
        metadata: { paymentId: payment.id },
      },
      tx,
    );
  }

  async cancel(user: AuthenticatedUser, bookingId: string, dto: CancelBookingDto) {
    const booking = await this.requireOwnedBooking(user, bookingId);
    if (booking.status === 'CANCELED') {
      return this.getById(user, bookingId);
    }

    if (booking.status === 'CONFIRMED' && booking.amountMinorUnits > 0n && booking.payment) {
      if (
        booking.payment.status === 'SUCCEEDED' ||
        booking.payment.status === 'PARTIALLY_REFUNDED'
      ) {
        await this.payments.refund(user, booking.payment.id, {
          amountMinorUnits: serializeMinorUnits(booking.amountMinorUnits),
          idempotencyKey: dto.idempotencyKey ?? `cancel-booking-${booking.id}`,
          ...(dto.reason ? { reason: dto.reason } : {}),
        });
      }
    }

    await this.releaseSeats(booking.id, user.id, dto.reason);
    return this.getById(user, bookingId);
  }

  async releaseAfterRefund(paymentId: string): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment?.bookingId) {
      return;
    }
    await this.releaseSeats(payment.bookingId, payment.payerUserId, 'payment_refunded');
  }

  async getById(user: AuthenticatedUser, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { participants: true, payment: true },
    });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }
    if (booking.bookerUserId !== user.id && !user.roles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('You do not have access to this booking');
    }
    return this.serialize(booking);
  }

  async listMine(user: AuthenticatedUser, query: PageQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = { bookerUserId: user.id };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.booking.count({ where }),
      this.prisma.booking.findMany({
        where,
        include: { participants: true, payment: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return paginated(
      items.map((item) => this.serialize(item)),
      total,
      page,
      pageSize,
    );
  }

  async resolveLeaderUserId(bookingId: string): Promise<string> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        tour: true,
        tourGroup: { include: { leaders: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }
    const primary = booking.tourGroup.leaders.find((leader) => leader.role === 'PRIMARY');
    if (primary) {
      return primary.userId;
    }
    if (booking.tour.ownerUserId) {
      return booking.tour.ownerUserId;
    }
    return booking.tour.createdByUserId;
  }

  private async releaseSeats(bookingId: string, actorUserId: string, reason?: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({ where: { id: bookingId } });
      if (!booking || booking.status === 'CANCELED') {
        return;
      }

      await tx.$queryRaw`SELECT id FROM tour_groups WHERE id = ${booking.tourGroupId}::uuid FOR UPDATE`;
      const group = await tx.tourGroup.findUniqueOrThrow({ where: { id: booking.tourGroupId } });

      if (booking.status === 'RESERVED' || booking.status === 'PENDING') {
        await tx.tourGroup.update({
          where: { id: group.id },
          data: {
            reservedSeats: { decrement: booking.participantCount },
            status: group.status === 'FULL' ? 'OPEN' : group.status,
          },
        });
      } else if (booking.status === 'CONFIRMED') {
        await tx.tourGroup.update({
          where: { id: group.id },
          data: {
            confirmedSeats: { decrement: booking.participantCount },
            status: group.status === 'FULL' ? 'OPEN' : group.status,
          },
        });
        await tx.tourGroupMember.updateMany({
          where: { bookingId: booking.id },
          data: { status: 'LEFT' },
        });
      }

      await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'CANCELED', canceledAt: new Date() },
      });
      await this.audit.record(
        {
          actorUserId,
          action: 'BOOKING_CANCELED',
          resourceType: 'booking',
          resourceId: booking.id,
          ...(reason ? { metadata: { reason } } : {}),
        },
        tx,
      );
    });
  }

  private async addMember(
    tx: Prisma.TransactionClient,
    tourGroupId: string,
    userId: string,
    bookingId: string,
  ) {
    await tx.tourGroupMember.upsert({
      where: { tourGroupId_userId: { tourGroupId, userId } },
      create: { tourGroupId, userId, bookingId, status: 'ACTIVE' },
      update: { bookingId, status: 'ACTIVE' },
    });
  }

  private async requireOwnedBooking(user: AuthenticatedUser, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { payment: true },
    });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }
    if (booking.bookerUserId !== user.id) {
      throw new ForbiddenException('You do not have access to this booking');
    }
    return booking;
  }

  serialize(
    booking: Booking & {
      participants?: Array<{
        id: string;
        displayName: string;
        email: string | null;
        userId: string | null;
      }>;
      payment?: Payment | null;
    },
  ) {
    return {
      id: booking.id,
      tourId: booking.tourId,
      tourGroupId: booking.tourGroupId,
      bookerUserId: booking.bookerUserId,
      status: booking.status,
      participantCount: booking.participantCount,
      amountMinorUnits: serializeMinorUnits(booking.amountMinorUnits),
      currency: booking.currency,
      paymentId: booking.payment?.id ?? null,
      paymentStatus: booking.payment?.status ?? null,
      participants: booking.participants?.map((participant) => ({
        id: participant.id,
        displayName: participant.displayName,
        email: participant.email,
        userId: participant.userId,
      })),
      reservedAt: booking.reservedAt?.toISOString() ?? null,
      confirmedAt: booking.confirmedAt?.toISOString() ?? null,
      canceledAt: booking.canceledAt?.toISOString() ?? null,
      createdAt: booking.createdAt.toISOString(),
    };
  }
}
