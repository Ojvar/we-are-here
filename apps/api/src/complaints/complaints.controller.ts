import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { ComplaintsService } from './complaints.service.js';
import { CreateComplaintDto } from './dto/create-complaint.dto.js';
import { CreateModerationActionDto } from './dto/moderation-action.dto.js';
import { ResolveComplaintDto } from './dto/resolve-complaint.dto.js';

@ApiTags('complaints')
@ApiBearerAuth()
@Controller()
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Post('complaints')
  @ApiOperation({
    summary: 'File a complaint against a tour, group, leader, organization, or content',
  })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateComplaintDto) {
    return this.complaints.create(user, dto);
  }

  @Get('complaints/mine')
  @ApiOperation({ summary: 'List complaints filed by the current user' })
  listMine(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.complaints.listMine(user, query);
  }

  @Get('complaints/:complaintId')
  @ApiOperation({ summary: 'Read a complaint. Complainants see their own; moderators see all.' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId', new ParseUUIDPipe()) complaintId: string,
  ) {
    return this.complaints.getById(user, complaintId);
  }

  @Get('admin/complaints')
  @ApiOperation({ summary: 'List platform complaints. PLATFORM_ADMIN or SUPPORT_AGENT only.' })
  listAdmin(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.complaints.listAdmin(user, query);
  }

  @Post('admin/complaints/:complaintId/review')
  @ApiOperation({ summary: 'Move a complaint from OPEN to UNDER_REVIEW' })
  startReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId', new ParseUUIDPipe()) complaintId: string,
    @Body() dto: ResolveComplaintDto,
  ) {
    return this.complaints.startReview(user, complaintId, dto);
  }

  @Post('admin/complaints/:complaintId/resolve')
  @ApiOperation({ summary: 'Resolve a complaint that is UNDER_REVIEW' })
  resolve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId', new ParseUUIDPipe()) complaintId: string,
    @Body() dto: ResolveComplaintDto,
  ) {
    return this.complaints.resolve(user, complaintId, dto);
  }

  @Post('admin/complaints/:complaintId/dismiss')
  @ApiOperation({ summary: 'Dismiss a complaint that is UNDER_REVIEW' })
  dismiss(
    @CurrentUser() user: AuthenticatedUser,
    @Param('complaintId', new ParseUUIDPipe()) complaintId: string,
    @Body() dto: ResolveComplaintDto,
  ) {
    return this.complaints.dismiss(user, complaintId, dto);
  }

  @Post('admin/moderation/actions')
  @ApiOperation({ summary: 'Record an immutable moderation action' })
  recordAction(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateModerationActionDto) {
    return this.complaints.recordAction(user, dto);
  }

  @Get('admin/moderation/actions')
  @ApiOperation({ summary: 'List immutable moderation actions' })
  listActions(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.complaints.listActions(user, query);
  }
}
