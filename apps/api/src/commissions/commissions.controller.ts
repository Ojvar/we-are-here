import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { CommissionsService } from './commissions.service.js';
import { CreateCommissionRuleDto } from './dto/create-commission-rule.dto.js';
import { RecordLeaderEarningDto } from './dto/record-earning.dto.js';

@ApiTags('admin-finance')
@ApiBearerAuth()
@Roles('PLATFORM_ADMIN')
@Controller('admin')
export class CommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get('commission-rules')
  @ApiOperation({ summary: 'List versioned commission rules. Restricted to PLATFORM_ADMIN.' })
  listRules(@Query() query: PageQueryDto) {
    return this.commissions.listRules(query);
  }

  @Post('commission-rules')
  @ApiOperation({
    summary: 'Create a new commission rule version. Previous active versions are superseded.',
  })
  createRule(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCommissionRuleDto) {
    return this.commissions.createRule(user.id, dto);
  }

  @Post('finance/earnings')
  @ApiOperation({
    summary:
      'Record a captured leader earning, apply the active commission rule, and post ledger entries.',
  })
  recordEarning(@CurrentUser() user: AuthenticatedUser, @Body() dto: RecordLeaderEarningDto) {
    return this.commissions.recordLeaderEarning(user.id, dto);
  }
}
