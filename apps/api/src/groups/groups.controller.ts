import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { AssignGroupLeaderDto } from './dto/assign-group-leader.dto.js';
import { CreateTourGroupDto } from './dto/create-tour-group.dto.js';
import { UpdateGroupMemberDto } from './dto/update-group-member.dto.js';
import { UpdateTourGroupDto } from './dto/update-tour-group.dto.js';
import { GroupsService } from './groups.service.js';

@ApiTags('tour-groups')
@ApiBearerAuth()
@Controller()
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Post('tours/:tourId/groups')
  @ApiOperation({ summary: 'Create a tour group/departure for a managed tour' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: CreateTourGroupDto,
  ) {
    return this.groups.create(user, tourId, dto);
  }

  @Get('tours/:tourId/groups')
  @ApiOperation({ summary: 'List groups for a managed tour' })
  listForTour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.groups.listForTour(user, tourId, query);
  }

  @Get('tour-groups/:groupId')
  @ApiOperation({ summary: 'Read private tour group details. Cross-group access is denied.' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.groups.getById(user, groupId);
  }

  @Post('tour-groups/:groupId/operations/start')
  @ApiOperation({ summary: 'Start tour group operations and open the live tracking window' })
  startOperations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.groups.startOperations(user, groupId);
  }

  @Post('tour-groups/:groupId/operations/end')
  @ApiOperation({ summary: 'End tour group operations and stop live location tracking' })
  endOperations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.groups.endOperations(user, groupId);
  }

  @Patch('tour-groups/:groupId')
  @ApiOperation({ summary: 'Update a tour group lifecycle or capacity' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: UpdateTourGroupDto,
  ) {
    return this.groups.update(user, groupId, dto);
  }

  @Post('tour-groups/:groupId/leaders')
  @ApiOperation({ summary: 'Assign a primary or co-leader to a tour group' })
  assignLeader(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: AssignGroupLeaderDto,
  ) {
    return this.groups.assignLeader(user, groupId, dto);
  }

  @Get('tour-groups/:groupId/members')
  @ApiOperation({ summary: 'List private group members. Cross-group access is denied.' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.groups.listMembers(user, groupId, query);
  }

  @Patch('tour-groups/:groupId/members/:memberId')
  @ApiOperation({ summary: 'Update a tour group membership status' })
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('memberId', new ParseUUIDPipe()) memberId: string,
    @Body() dto: UpdateGroupMemberDto,
  ) {
    return this.groups.updateMember(user, groupId, memberId, dto);
  }
}
