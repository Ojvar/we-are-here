import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { CreateMemoryCommentDto } from './dto/create-memory-comment.dto.js';
import { CreateMemoryDto } from './dto/create-memory.dto.js';
import { ModerateMemoryDto } from './dto/moderate-memory.dto.js';
import { MemoriesService } from './memories.service.js';

@ApiTags('memories')
@Controller()
export class MemoriesController {
  constructor(private readonly memories: MemoriesService) {}

  @Public()
  @Get('public/memories')
  @ApiOperation({ summary: 'List memories that are publicly approved with owner consent' })
  listPublic(@Query() query: PageQueryDto) {
    return this.memories.listPublic(query);
  }

  @Public()
  @Get('public/memories/:memoryId')
  @ApiOperation({
    summary: 'Read a publicly approved memory. Consent revocation hides it immediately.',
  })
  getPublic(@Param('memoryId', new ParseUUIDPipe()) memoryId: string) {
    return this.memories.getPublic(memoryId);
  }

  @Post('tour-groups/:groupId/memories')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a group memory from a ready media asset owned by the caller' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: CreateMemoryDto,
  ) {
    return this.memories.create(user, groupId, dto);
  }

  @Get('tour-groups/:groupId/memories')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the group album. Cross-group access returns 403.' })
  listAlbum(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.memories.listAlbum(user, groupId, query);
  }

  @Get('memories/:memoryId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read a memory after visibility and membership checks' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
  ) {
    return this.memories.getById(user, memoryId);
  }

  @Post('memories/:memoryId/public-consent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Grant explicit owner consent for public sharing' })
  grantConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
  ) {
    return this.memories.grantPublicConsent(user, memoryId);
  }

  @Post('memories/:memoryId/revoke-public-consent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke owner public-sharing consent and remove public visibility' })
  revokeConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
  ) {
    return this.memories.revokePublicConsent(user, memoryId);
  }

  @Post('tour-groups/:groupId/memories/:memoryId/approve')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve a group memory. Leaders and tour managers only.' })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Body() dto: ModerateMemoryDto,
  ) {
    return this.memories.moderate(user, groupId, memoryId, 'APPROVE', dto.reason);
  }

  @Post('tour-groups/:groupId/memories/:memoryId/reject')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reject a group memory. Leaders and tour managers only.' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Body() dto: ModerateMemoryDto,
  ) {
    return this.memories.moderate(user, groupId, memoryId, 'REJECT', dto.reason);
  }

  @Post('tour-groups/:groupId/memories/:memoryId/hide')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Hide a group memory. Leaders and tour managers only.' })
  hide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Body() dto: ModerateMemoryDto,
  ) {
    return this.memories.moderate(user, groupId, memoryId, 'HIDE', dto.reason);
  }

  @Post('memories/:memoryId/comments')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Comment on a memory the caller can access' })
  addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Body() dto: CreateMemoryCommentDto,
  ) {
    return this.memories.addComment(user, memoryId, dto);
  }

  @Get('memories/:memoryId/comments')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List comments on a memory the caller can access' })
  listComments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
    @Query() query: PageQueryDto,
  ) {
    return this.memories.listComments(user, memoryId, query);
  }

  @Post('memories/:memoryId/likes')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Like a memory. Repeated likes are idempotent.' })
  like(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
  ) {
    return this.memories.like(user, memoryId);
  }

  @Delete('memories/:memoryId/likes')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Unlike a memory. Repeated unlikes are idempotent.' })
  unlike(
    @CurrentUser() user: AuthenticatedUser,
    @Param('memoryId', new ParseUUIDPipe()) memoryId: string,
  ) {
    return this.memories.unlike(user, memoryId);
  }
}
