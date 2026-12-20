import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { CreateOrganizationDto } from './dto/create-organization.dto.js';
import { InviteMemberDto } from './dto/invite-member.dto.js';
import { ListQueryDto } from './dto/list-query.dto.js';
import { UpdateMemberDto } from './dto/update-member.dto.js';
import { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  @ApiOperation({ summary: 'Create an organization and become its owner' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List organizations the current user belongs to or is invited to' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListQueryDto) {
    return this.organizations.listForUser(user.id, query);
  }

  @Get(':organizationId')
  @ApiOperation({
    summary: 'Read an organization. Requires active membership in that organization.',
  })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.organizations.getById(user.id, organizationId);
  }

  @Patch(':organizationId')
  @ApiOperation({ summary: 'Update an organization. Requires OWNER or ADMIN membership.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizations.update(user.id, organizationId, dto);
  }

  @Get(':organizationId/members')
  @ApiOperation({ summary: 'List organization members. Requires active membership.' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: ListQueryDto,
  ) {
    return this.organizations.listMembers(user.id, organizationId, query);
  }

  @Post(':organizationId/members')
  @ApiOperation({ summary: 'Invite an existing user to the organization' })
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: InviteMemberDto,
  ) {
    return this.organizations.inviteMember(user.id, organizationId, dto);
  }

  @Post(':organizationId/invitations/accept')
  @ApiOperation({ summary: 'Accept a pending invitation to the organization' })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.organizations.acceptInvitation(user.id, organizationId);
  }

  @Patch(':organizationId/members/:memberId')
  @ApiOperation({ summary: 'Update an organization member role' })
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.organizations.updateMemberRole(user.id, organizationId, memberId, dto);
  }

  @Delete(':organizationId/members/:memberId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an organization member or leave the organization' })
  async removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
  ): Promise<void> {
    await this.organizations.removeMember(user.id, organizationId, memberId);
  }
}
