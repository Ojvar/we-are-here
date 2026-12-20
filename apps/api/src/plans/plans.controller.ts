import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { CreatePlanDto } from './dto/create-plan.dto.js';
import { ListPlansQueryDto } from './dto/list-plans-query.dto.js';
import { UpdatePlanDto } from './dto/update-plan.dto.js';
import { UpsertPlanFeatureDto } from './dto/upsert-plan-feature.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List active plans and their dynamic features' })
  list(@Query() query: ListPlansQueryDto) {
    return this.plans.listPublic(query);
  }

  @Public()
  @Get(':planId')
  @ApiOperation({ summary: 'Read an active plan and its features' })
  getById(@Param('planId', new ParseUUIDPipe()) planId: string) {
    return this.plans.getPublic(planId);
  }

  @Post()
  @Roles('PLATFORM_ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a plan. Restricted to PLATFORM_ADMIN.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePlanDto) {
    return this.plans.create(user.id, dto);
  }

  @Patch(':planId')
  @Roles('PLATFORM_ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a plan. Restricted to PLATFORM_ADMIN.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('planId', new ParseUUIDPipe()) planId: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return this.plans.update(user.id, planId, dto);
  }

  @Put(':planId/features')
  @Roles('PLATFORM_ADMIN')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create or update a dynamic plan feature. Restricted to PLATFORM_ADMIN.',
  })
  upsertFeature(
    @CurrentUser() user: AuthenticatedUser,
    @Param('planId', new ParseUUIDPipe()) planId: string,
    @Body() dto: UpsertPlanFeatureDto,
  ) {
    return this.plans.upsertFeature(user.id, planId, dto);
  }
}
