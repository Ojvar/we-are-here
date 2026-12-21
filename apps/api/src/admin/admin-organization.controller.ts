import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { ListSubscriptionsQueryDto } from '../subscriptions/dto/list-subscriptions-query.dto.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { AdminAccessService } from './admin-access.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import { AdminSupportService } from './admin-support.service.js';
import { AdminToursService } from './admin-tours.service.js';
import { AdminReasonDto } from './dto/admin-reason.dto.js';
import { CreateSupportNoteDto } from './dto/create-support-note.dto.js';
import { ListAdminAuditQueryDto } from './dto/list-admin-audit-query.dto.js';
import { ListAdminComplaintsQueryDto } from './dto/list-admin-complaints-query.dto.js';
import { ListAdminMemoriesQueryDto } from './dto/list-admin-memories-query.dto.js';
import { ListAdminToursQueryDto } from './dto/list-admin-tours-query.dto.js';
import { ListSupportNotesQueryDto } from './dto/list-support-notes-query.dto.js';

@ApiTags('admin-organization')
@ApiBearerAuth()
@Controller('admin/orgs/:organizationId')
export class AdminOrganizationController {
  constructor(
    private readonly access: AdminAccessService,
    private readonly organizations: AdminOrganizationsService,
    private readonly tours: AdminToursService,
    private readonly dashboard: AdminDashboardService,
    private readonly audit: AdminAuditService,
    private readonly support: AdminSupportService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Organization-scoped operational dashboard.' })
  dashboardSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.dashboard.organizationSummary(user, organizationId);
  }

  @Get('members')
  @ApiOperation({ summary: 'List members of the scoped organization.' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.organizations.listMembers(user, organizationId, query);
  }

  @Get('tours')
  @ApiOperation({ summary: 'List tours owned by the scoped organization.' })
  listTours(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListAdminToursQueryDto,
  ) {
    return this.tours.listForOrganization(user, organizationId, query);
  }

  @Post('tours/:tourId/force-archive')
  @ApiOperation({ summary: 'Force-archive a tour owned by the scoped organization.' })
  async forceArchiveTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: AdminReasonDto,
  ) {
    await this.access.requireOrganizationAdmin(user, organizationId);
    return this.tours.forceArchive(user, tourId, dto, organizationId);
  }

  @Post('tours/:tourId/suspend')
  @ApiOperation({ summary: 'Suspend a tour owned by the scoped organization.' })
  async suspendTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: AdminReasonDto,
  ) {
    await this.access.requireOrganizationAdmin(user, organizationId);
    return this.tours.suspend(user, tourId, dto, organizationId);
  }

  @Get('subscriptions')
  @ApiOperation({ summary: 'List subscriptions for the scoped organization.' })
  async listSubscriptions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListSubscriptionsQueryDto,
  ) {
    await this.access.requireOrganizationAdmin(user, organizationId);
    return this.subscriptions.listAdmin({ ...query, organizationId });
  }

  @Get('complaints')
  @ApiOperation({ summary: 'List complaints scoped to the organization.' })
  listComplaints(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListAdminComplaintsQueryDto,
  ) {
    return this.audit.listOrganizationComplaints(user, organizationId, query);
  }

  @Get('memories')
  @ApiOperation({ summary: 'List memories scoped to the organization.' })
  listMemories(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListAdminMemoriesQueryDto,
  ) {
    return this.audit.listOrganizationMemories(user, organizationId, query);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'List audit logs for the scoped organization.' })
  listAuditLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListAdminAuditQueryDto,
  ) {
    return this.audit.listOrganizationAuditLogs(user, organizationId, query);
  }

  @Get('support')
  @ApiOperation({ summary: 'Organization support overview.' })
  supportOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.support.organizationOverview(user, organizationId);
  }

  @Get('support/notes')
  @ApiOperation({ summary: 'List support notes for the scoped organization.' })
  listNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListSupportNotesQueryDto,
  ) {
    return this.support.listOrganizationNotes(user, organizationId, query);
  }

  @Post('support/notes')
  @ApiOperation({ summary: 'Create a support note for the scoped organization.' })
  createNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: CreateSupportNoteDto,
  ) {
    return this.support.createOrganizationNote(user, organizationId, dto);
  }
}
