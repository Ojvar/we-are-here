import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { GlobalRole } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { AssignRoleDto } from '../users/dto/assign-role.dto.js';
import { ListSubscriptionsQueryDto } from '../subscriptions/dto/list-subscriptions-query.dto.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { AdminAccessService } from './admin-access.service.js';
import { AdminAuditService } from './admin-audit.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import { AdminSupportService } from './admin-support.service.js';
import { AdminToursService } from './admin-tours.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminReasonDto } from './dto/admin-reason.dto.js';
import { CreateSupportNoteDto } from './dto/create-support-note.dto.js';
import { ListAdminAuditQueryDto } from './dto/list-admin-audit-query.dto.js';
import { ListAdminComplaintsQueryDto } from './dto/list-admin-complaints-query.dto.js';
import { ListAdminMemoriesQueryDto } from './dto/list-admin-memories-query.dto.js';
import { ListAdminOrganizationsQueryDto } from './dto/list-admin-organizations-query.dto.js';
import { ListAdminToursQueryDto } from './dto/list-admin-tours-query.dto.js';
import { ListAdminUsersQueryDto } from './dto/list-admin-users-query.dto.js';
import { ListSupportNotesQueryDto } from './dto/list-support-notes-query.dto.js';
import { ModerateAdminMemoryDto } from './dto/moderate-admin-memory.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminPlatformController {
  constructor(
    private readonly access: AdminAccessService,
    private readonly users: AdminUsersService,
    private readonly organizations: AdminOrganizationsService,
    private readonly tours: AdminToursService,
    private readonly dashboard: AdminDashboardService,
    private readonly audit: AdminAuditService,
    private readonly support: AdminSupportService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Read admin console context for the authenticated operator' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    await this.access.requireAdminConsoleAccess(user);
    return {
      userId: user.id,
      roles: user.roles,
      platformAdmin: this.access.isPlatformAdmin(user),
      supportAgent: this.access.isSupportAgent(user),
      organizations: await this.access.listManagedOrganizations(user),
    };
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Platform operational dashboard. PLATFORM_ADMIN or SUPPORT_AGENT.' })
  dashboardSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboard.platformSummary(user);
  }

  @Get('users')
  @ApiOperation({ summary: 'List and search users. PLATFORM_ADMIN only.' })
  listUsers(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAdminUsersQueryDto) {
    return this.users.list(user, query);
  }

  @Get('users/:userId')
  @ApiOperation({ summary: 'Inspect a user, roles, and organization memberships.' })
  getUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
  ) {
    return this.users.getById(user, userId);
  }

  @Post('users/:userId/suspend')
  @ApiOperation({ summary: 'Suspend a user and revoke active sessions.' })
  suspendUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.users.suspend(user, userId, dto);
  }

  @Post('users/:userId/reactivate')
  @ApiOperation({ summary: 'Reactivate a suspended user.' })
  reactivateUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.users.reactivate(user, userId, dto);
  }

  @Post('users/:userId/roles')
  @ApiOperation({ summary: 'Assign a global role. PLATFORM_ADMIN only.' })
  assignRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: AssignRoleDto,
  ) {
    return this.users.assignRole(user, userId, dto.role);
  }

  @Delete('users/:userId/roles/:role')
  @ApiOperation({ summary: 'Revoke a global role with last-admin and self-demotion guards.' })
  revokeRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('role') role: GlobalRole,
  ) {
    return this.users.revokeRole(user, userId, role);
  }

  @Get('organizations')
  @ApiOperation({ summary: 'List and search organizations. PLATFORM_ADMIN only.' })
  listOrganizations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAdminOrganizationsQueryDto,
  ) {
    return this.organizations.list(user, query);
  }

  @Get('organizations/:organizationId')
  @ApiOperation({ summary: 'Inspect an organization. Platform or owning org admin.' })
  getOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.organizations.getById(user, organizationId);
  }

  @Get('organizations/:organizationId/members')
  @ApiOperation({ summary: 'Inspect organization members.' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.organizations.listMembers(user, organizationId, query);
  }

  @Get('organizations/:organizationId/tours')
  @ApiOperation({ summary: 'Inspect organization tours.' })
  listOrganizationTours(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.organizations.listTours(user, organizationId, query);
  }

  @Post('organizations/:organizationId/verify')
  @ApiOperation({ summary: 'Verify an organization. PLATFORM_ADMIN only.' })
  verifyOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.organizations.verify(user, organizationId, dto);
  }

  @Post('organizations/:organizationId/suspend')
  @ApiOperation({ summary: 'Suspend an organization. PLATFORM_ADMIN only.' })
  suspendOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.organizations.suspend(user, organizationId, dto);
  }

  @Post('organizations/:organizationId/reactivate')
  @ApiOperation({ summary: 'Reactivate a suspended organization. PLATFORM_ADMIN only.' })
  reactivateOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.organizations.reactivate(user, organizationId, dto);
  }

  @Get('tours')
  @ApiOperation({ summary: 'List and filter tours. PLATFORM_ADMIN only.' })
  listTours(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAdminToursQueryDto) {
    return this.tours.list(user, query);
  }

  @Get('tours/:tourId')
  @ApiOperation({ summary: 'Inspect a tour.' })
  getTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
  ) {
    return this.tours.getById(user, tourId);
  }

  @Post('tours/:tourId/force-archive')
  @ApiOperation({ summary: 'Force-archive a tour, including tours with active bookings.' })
  forceArchiveTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.tours.forceArchive(user, tourId, dto);
  }

  @Post('tours/:tourId/suspend')
  @ApiOperation({ summary: 'Suspend a tour so it is hidden from public discovery.' })
  suspendTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.tours.suspend(user, tourId, dto);
  }

  @Post('tours/:tourId/reactivate')
  @ApiOperation({ summary: 'Reactivate a suspended tour.' })
  reactivateTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.tours.reactivate(user, tourId, dto);
  }

  @Get('subscriptions/overview')
  @ApiOperation({ summary: 'Subscriptions overview for platform operators.' })
  listSubscriptions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSubscriptionsQueryDto,
  ) {
    this.access.requirePlatformAdmin(user);
    return this.subscriptions.listAdmin(query);
  }

  @Get('complaints/queue')
  @ApiOperation({ summary: 'Filterable complaints queue.' })
  listComplaints(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAdminComplaintsQueryDto,
  ) {
    return this.audit.listComplaints(user, query);
  }

  @Get('memories')
  @ApiOperation({ summary: 'List memories pending or completed moderation.' })
  listMemories(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAdminMemoriesQueryDto) {
    return this.audit.listMemories(user, query);
  }

  @Post('memories/:memoryId/moderate')
  @ApiOperation({ summary: 'Approve, reject, or hide a memory from the admin console.' })
  moderateMemory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Body() dto: ModerateAdminMemoryDto,
  ) {
    return this.audit.moderateMemory(user, memoryId, dto);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Paginated, filterable audit log view.' })
  listAuditLogs(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAdminAuditQueryDto) {
    return this.audit.listAuditLogs(user, query);
  }

  @Get('moderation-actions')
  @ApiOperation({ summary: 'Paginated immutable moderation action view.' })
  listModerationActions(@CurrentUser() user: AuthenticatedUser, @Query() query: PageQueryDto) {
    return this.audit.listModerationActions(user, query);
  }

  @Get('support')
  @ApiOperation({ summary: 'Support overview over complaints, bookings, and suspended users.' })
  supportOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.support.overview(user);
  }

  @Get('support/notes')
  @ApiOperation({ summary: 'List internal support notes.' })
  listSupportNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSupportNotesQueryDto,
  ) {
    return this.support.listNotes(user, query);
  }

  @Post('support/notes')
  @ApiOperation({ summary: 'Create an internal support note.' })
  createSupportNote(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSupportNoteDto) {
    return this.support.createNote(user, dto);
  }
}
