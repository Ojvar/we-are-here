import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import type { PageQueryDto } from '../common/dto/page-query.dto.js';
import { PrismaService } from '../database/prisma.service.js';
import type { TourReview } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import type { CreateReviewDto } from './dto/create-review.dto.js';
import { reviewEligibilityFailure } from './review-eligibility.js';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, bookingId: string, dto: CreateReviewDto) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { tourGroup: true, tour: true },
    });
    if (!booking) {
      throw new NotFoundException('Booking was not found');
    }

    const failure = reviewEligibilityFailure({
      bookingStatus: booking.status,
      bookerUserId: booking.bookerUserId,
      reviewerUserId: user.id,
      groupStatus: booking.tourGroup.status,
    });
    if (failure) {
      throw new ForbiddenException(failure);
    }

    const existing = await this.prisma.tourReview.findFirst({
      where: {
        OR: [{ bookingId }, { tourGroupId: booking.tourGroupId, reviewerUserId: user.id }],
      },
    });
    if (existing) {
      throw new ConflictException('A review already exists for this booking');
    }

    const created = await this.prisma.tourReview.create({
      data: {
        tourId: booking.tourId,
        tourGroupId: booking.tourGroupId,
        bookingId: booking.id,
        reviewerUserId: user.id,
        rating: dto.rating,
        body: dto.body,
        status: 'VISIBLE',
        ...(dto.title ? { title: dto.title } : {}),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'TOUR_REVIEW_CREATED',
      resourceType: 'tour_review',
      resourceId: created.id,
    });
    return this.serialize(created);
  }

  async listPublic(tourId: string, query: PageQueryDto) {
    await this.requirePublishedTour(tourId);
    const { page, pageSize, skip } = resolvePage(query);
    const where = { tourId, status: 'VISIBLE' as const };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tourReview.count({ where }),
      this.prisma.tourReview.findMany({
        where,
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

  async ratingSummary(tourId: string) {
    await this.requirePublishedTour(tourId);
    const aggregate = await this.prisma.tourReview.aggregate({
      where: { tourId, status: 'VISIBLE' },
      _avg: { rating: true },
      _count: { rating: true },
    });
    return {
      tourId,
      averageRating: aggregate._avg.rating ? Number(aggregate._avg.rating.toFixed(2)) : 0,
      reviewCount: aggregate._count.rating,
    };
  }

  private async requirePublishedTour(tourId: string): Promise<void> {
    const tour = await this.prisma.tour.findUnique({ where: { id: tourId } });
    if (!tour || tour.status !== 'PUBLISHED') {
      throw new NotFoundException('Tour was not found');
    }
  }

  serialize(review: TourReview) {
    return {
      id: review.id,
      tourId: review.tourId,
      tourGroupId: review.tourGroupId,
      bookingId: review.bookingId,
      reviewerUserId: review.reviewerUserId,
      rating: review.rating,
      title: review.title,
      body: review.body,
      status: review.status,
      createdAt: review.createdAt.toISOString(),
    };
  }
}
