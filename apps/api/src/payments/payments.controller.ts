import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { CheckoutDto } from './dto/checkout.dto.js';
import { PaymentCallbackDto } from './dto/payment-callback.dto.js';
import { RefundPaymentDto } from './dto/refund.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('checkout')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a subscription checkout with a sandbox payment adapter' })
  checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto) {
    return this.payments.checkout(user, dto);
  }

  @Public()
  @Post('callbacks/iran')
  @ApiOperation({
    summary: 'Iran-style redirect/verify callback. Sandbox MOCK_IR adapter with HMAC verification.',
  })
  iranCallback(@Body() dto: PaymentCallbackDto) {
    return this.payments.handleCallback('MOCK_IR', dto);
  }

  @Public()
  @Post('webhooks/intl')
  @ApiOperation({
    summary:
      'International checkout/webhook callback. Sandbox MOCK_INTL adapter with HMAC verification.',
  })
  intlWebhook(@Body() dto: PaymentCallbackDto) {
    return this.payments.handleCallback('MOCK_INTL', dto);
  }

  @Get(':paymentId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read a payment belonging to the current user' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
  ) {
    return this.payments.getById(user, paymentId);
  }

  @Post(':paymentId/refunds')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Refund a captured payment and post compensating ledger entries' })
  refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Body() dto: RefundPaymentDto,
  ) {
    return this.payments.refund(user, paymentId, dto);
  }
}
