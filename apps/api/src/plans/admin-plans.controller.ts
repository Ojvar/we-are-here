import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { ListPlansQueryDto } from './dto/list-plans-query.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('admin-plans')
@ApiBearerAuth()
@Roles('PLATFORM_ADMIN')
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiOperation({ summary: 'List all plans, including drafts. Restricted to PLATFORM_ADMIN.' })
  list(@Query() query: ListPlansQueryDto) {
    return this.plans.listAdmin(query);
  }
}
