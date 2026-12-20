import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { CreatePayoutDto } from './dto/create-payout.dto.js';
import { ReviewPayoutDto } from './dto/review-payout.dto.js';
import { PayoutsService } from './payouts.service.js';

@ApiTags('payouts')
@ApiBearerAuth()
@Controller()
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get('finance/balance')
  @ApiOperation({ summary: 'Read the current leader balance for a currency' })
  balance(@CurrentUser() user: AuthenticatedUser, @Query('currency') currency = 'IRR') {
    return this.payouts.getBalance(user, currency.toUpperCase());
  }

  @Post('payouts')
  @ApiOperation({ summary: 'Request a leader payout when eligibility conditions are met' })
  request(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePayoutDto) {
    return this.payouts.requestPayout(user, dto);
  }

  @Get('payouts')
  @ApiOperation({ summary: 'List payout requests for the current leader' })
  listMine(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.payouts.listMine(user, query);
  }

  @Get('admin/payouts')
  @Roles('PLATFORM_ADMIN')
  @ApiOperation({ summary: 'List all payout requests. Restricted to PLATFORM_ADMIN.' })
  listAdmin(@Query() query: PageQueryDto) {
    return this.payouts.listAdmin(query);
  }

  @Post('admin/payouts/:payoutId/review')
  @Roles('PLATFORM_ADMIN')
  @ApiOperation({
    summary: 'Approve, reject, or mark a payout paid. Restricted to PLATFORM_ADMIN.',
  })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payoutId', new ParseUUIDPipe()) payoutId: string,
    @Body() dto: ReviewPayoutDto,
  ) {
    return this.payouts.review(user.id, payoutId, dto);
  }
}
