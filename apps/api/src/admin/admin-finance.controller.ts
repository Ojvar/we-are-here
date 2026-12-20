import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { ListPaymentsQueryDto } from '../payments/dto/list-payments-query.dto.js';
import { PaymentsService } from '../payments/payments.service.js';
import { ListSubscriptionsQueryDto } from '../subscriptions/dto/list-subscriptions-query.dto.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';

@ApiTags('admin-finance')
@ApiBearerAuth()
@Roles('PLATFORM_ADMIN')
@Controller('admin')
export class AdminFinanceController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly payments: PaymentsService,
    private readonly ledger: LedgerService,
  ) {}

  @Get('subscriptions')
  @ApiOperation({ summary: 'List all subscriptions. Restricted to PLATFORM_ADMIN.' })
  listSubscriptions(@Query() query: ListSubscriptionsQueryDto) {
    return this.subscriptions.listAdmin(query);
  }

  @Get('payments')
  @ApiOperation({ summary: 'List all payments. Restricted to PLATFORM_ADMIN.' })
  listPayments(@Query() query: ListPaymentsQueryDto) {
    return this.payments.listAdmin(query);
  }

  @Get('ledger')
  @ApiOperation({ summary: 'List ledger journals and entries. Restricted to PLATFORM_ADMIN.' })
  async listLedger(@Query() query: PageQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const result = await this.ledger.listJournals(page, pageSize);
    return { ...result, page, pageSize };
  }
}
