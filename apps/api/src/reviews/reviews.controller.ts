import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post('bookings/:bookingId/review')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a verified review. Requires a confirmed booking on a completed tour group.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviews.create(user, bookingId, dto);
  }

  @Public()
  @Get('tours/:tourId/reviews')
  @ApiOperation({ summary: 'List visible reviews for a published tour' })
  listPublic(@Param('tourId', new ParseUUIDPipe()) tourId: string, @Query() query: PageQueryDto) {
    return this.reviews.listPublic(tourId, query);
  }

  @Public()
  @Get('tours/:tourId/rating-summary')
  @ApiOperation({ summary: 'Read the aggregate rating summary for a published tour' })
  ratingSummary(@Param('tourId', new ParseUUIDPipe()) tourId: string) {
    return this.reviews.ratingSummary(tourId);
  }
}
