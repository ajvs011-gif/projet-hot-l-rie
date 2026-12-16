import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import {
  CreateChatChannelDto,
  ListChatQueryDto,
  SendChatMessageDto,
} from './dto/chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat')
@ApiBearerAuth()
@Controller('chat')
@RequirePermissions('chat:use')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('channels')
  listChannels(
    @Query() query: ListChatQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.chat.listChannels(query, actor);
  }

  @Post('channels')
  createChannel(
    @Body() dto: CreateChatChannelDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.chat.createChannel(dto, actor);
  }

  @Get('channels/:channelId/messages')
  listMessages(
    @Param('channelId', ParseIntPipe) channelId: number,
    @Query() query: ListChatQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.chat.listMessages(channelId, query, actor);
  }

  @Post('channels/:channelId/messages')
  sendMessage(
    @Param('channelId', ParseIntPipe) channelId: number,
    @Body() dto: SendChatMessageDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.chat.sendMessage(channelId, dto, actor);
  }
}
