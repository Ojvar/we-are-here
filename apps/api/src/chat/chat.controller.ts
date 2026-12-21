import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { ChatFanoutService } from './chat-fanout.service.js';
import { ChatService } from './chat.service.js';
import { CatchUpChatQueryDto, ListChatMessagesQueryDto } from './dto/list-chat-query.dto.js';
import { CreateDirectConversationDto } from './dto/create-direct-conversation.dto.js';
import { SendChatMessageDto } from './dto/send-chat-message.dto.js';
import { ListChatReceiptsQueryDto, UpdateChatReceiptsDto } from './dto/update-receipts.dto.js';

@ApiTags('chat')
@ApiBearerAuth()
@Controller()
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly fanout: ChatFanoutService,
  ) {}

  @Post('tour-groups/:groupId/chat')
  @ApiOperation({ summary: 'Get or create the group conversation for an active tour group' })
  ensureGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.chat.ensureGroupConversation(user, groupId);
  }

  @Post('chat/direct')
  @ApiOperation({
    summary:
      'Get or create a direct conversation with a user who shares a tour group or organization',
  })
  ensureDirect(@CurrentUser() user: AuthenticatedUser, @Body() body: CreateDirectConversationDto) {
    return this.chat.ensureDirectConversation(user, body.peerUserId, {
      ...(body.tourGroupId ? { tourGroupId: body.tourGroupId } : {}),
      ...(body.organizationId ? { organizationId: body.organizationId } : {}),
    });
  }

  @Get('chat/conversations')
  @ApiOperation({ summary: 'List conversations the current user can still access' })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.chat.listMine(user);
  }

  @Get('chat/conversations/:conversationId')
  @ApiOperation({ summary: 'Read a conversation after resource-level authorization' })
  getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return this.chat.getConversation(user, conversationId);
  }

  @Get('chat/conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Paginate conversation history with cursor and limit' })
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query() query: ListChatMessagesQueryDto,
  ) {
    return this.chat.listMessages(user, conversationId, query);
  }

  @Get('chat/conversations/:conversationId/catch-up')
  @ApiOperation({ summary: 'Fetch missed messages after a message id or timestamp' })
  catchUp(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query() query: CatchUpChatQueryDto,
  ) {
    return this.chat.catchUp(user, conversationId, query);
  }

  @Post('chat/conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Send an idempotent chat message using clientMessageId' })
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() body: SendChatMessageDto,
  ) {
    const result = await this.chat.sendMessage(user, conversationId, body);
    if (!result.duplicate) {
      this.fanout.emitToConversation(conversationId, 'message:created', result.message);
    }
    return result;
  }

  @Post('chat/conversations/:conversationId/receipts')
  @ApiOperation({ summary: 'Update delivery or read receipts for conversation messages' })
  async updateReceipts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() body: UpdateChatReceiptsDto,
  ) {
    const result = await this.chat.updateReceipts(user, conversationId, body);
    this.fanout.emitToConversation(conversationId, 'receipt:updated', result);
    return result;
  }

  @Get('chat/conversations/:conversationId/receipts')
  @ApiOperation({ summary: 'Paginate read-receipt updates with cursor and limit' })
  listReceipts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query() query: ListChatReceiptsQueryDto,
  ) {
    return this.chat.listReceipts(user, conversationId, query);
  }
}
