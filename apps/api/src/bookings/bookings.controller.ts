import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { BookingsService } from './bookings.service.js';
import { CancelBookingDto } from './dto/cancel-booking.dto.js';
import { CheckoutBookingDto } from './dto/checkout-booking.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';

@ApiTags('bookings')
@ApiBearerAuth()
@Controller()
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post('tour-groups/:groupId/bookings')
  @ApiOperation({ summary: 'Reserve seats on a tour group with atomic capacity enforcement' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: CreateBookingDto,
  ) {
    return this.bookings.create(user, groupId, dto);
  }

  @Get('bookings')
  @ApiOperation({ summary: 'List bookings for the current user' })
  listMine(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.bookings.listMine(user, query);
  }

  @Get('bookings/:bookingId')
  @ApiOperation({ summary: 'Read a booking belonging to the current user' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.bookings.getById(user, bookingId);
  }

  @Post('bookings/:bookingId/checkout')
  @ApiOperation({ summary: 'Start Phase 3 sandbox checkout for a reserved paid booking' })
  checkout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() dto: CheckoutBookingDto,
  ) {
    return this.bookings.checkout(user, bookingId, dto);
  }

  @Post('bookings/:bookingId/cancel')
  @ApiOperation({ summary: 'Cancel a booking, release seats, and refund paid captures' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookings.cancel(user, bookingId, dto);
  }
}
