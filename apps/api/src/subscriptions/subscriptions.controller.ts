import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto.js';
import { CreateSubscriptionDto } from './dto/create-subscription.dto.js';
import { ListSubscriptionsQueryDto } from './dto/list-subscriptions-query.dto.js';
import { UpgradeSubscriptionDto } from './dto/upgrade-subscription.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';

@ApiTags('subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a tour-leader or organization subscription' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSubscriptionDto) {
    return this.subscriptions.create(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List subscriptions visible to the current user' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListSubscriptionsQueryDto) {
    return this.subscriptions.listMine(user, query);
  }

  @Get(':subscriptionId')
  @ApiOperation({ summary: 'Read a subscription the current user is authorized to see' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
  ) {
    return this.subscriptions.getById(user, subscriptionId);
  }

  @Get(':subscriptionId/entitlements')
  @ApiOperation({ summary: 'Evaluate dynamic entitlements for a subscription' })
  entitlements(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
  ) {
    return this.subscriptions.getEntitlements(user, subscriptionId);
  }

  @Post(':subscriptionId/activate')
  @ApiOperation({
    summary: 'Activate a pending or past-due subscription after payment when required',
  })
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
  ) {
    return this.subscriptions.activate(user, subscriptionId);
  }

  @Post(':subscriptionId/upgrade')
  @ApiOperation({ summary: 'Upgrade an active subscription. Paid upgrades require checkout.' })
  upgrade(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
    @Body() dto: UpgradeSubscriptionDto,
  ) {
    return this.subscriptions.upgrade(user, subscriptionId, dto);
  }

  @Post(':subscriptionId/cancel')
  @ApiOperation({ summary: 'Cancel a subscription immediately or at period end' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
    @Body() dto: CancelSubscriptionDto,
  ) {
    return this.subscriptions.cancel(user, subscriptionId, dto);
  }

  @Post(':subscriptionId/renew')
  @ApiOperation({ summary: 'Renew a free subscription. Paid renewals require checkout.' })
  renew(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
  ) {
    return this.subscriptions.renew(user, subscriptionId);
  }
}
