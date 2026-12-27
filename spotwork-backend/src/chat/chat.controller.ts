import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { ChannelsService } from './channels.service.js';
import {
  ChannelDto,
  ChatSettingsDto,
  ConversationListDto,
  CreateChannelDto,
  EditMessageDto,
  FindMessagesQuery,
  FlagDto,
  FoundMessageListDto,
  MessageDto,
  MessageListDto,
  MessageQuery,
  MyChannelDto,
  OpenChannelListDto,
  ReactDto,
  ReadDto,
  SendMessageDto,
  SetChannelMemberDto,
  StartConversationDto,
  UpdateChannelDto,
  UpdateChatSettingsDto,
} from './chat.dto.js';
import { MessagesService } from './messages.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** Open to all staff. The services answer only for conversations the caller may read; see ADR 0012. */
@ApiTags('Chat')
@Controller('chat')
export class ChatController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly messages: MessagesService,
  ) {}

  /** The caller's own channels and conversations. */
  @Get('channels')
  mine(@Me() me: Principal): Promise<ConversationListDto> {
    return this.channels.mine(me);
  }

  /** Public channels where the caller works and has not joined. */
  @Get('channels/open')
  open(@Me() me: Principal, @Query() query: PageQuery): Promise<OpenChannelListDto> {
    return this.channels.open(me, query.search);
  }

  /** Searches messages, or lists saved ones. At most the 50 newest. */
  @Get('messages')
  find(@Me() me: Principal, @Query() query: FindMessagesQuery): Promise<FoundMessageListDto> {
    return this.messages.find(me, query);
  }

  @Post('channels')
  create(@Me() me: Principal, @Body() dto: CreateChannelDto): Promise<ChannelDto> {
    return this.channels.create(me, dto);
  }

  /** Opens the conversation with these people, starting it if there is none. */
  @Post('conversations') @HttpCode(200)
  start(@Me() me: Principal, @Body() dto: StartConversationDto): Promise<ChannelDto> {
    return this.channels.start(me, dto);
  }

  @Get('settings/mine')
  settings(@Me() me: Principal): Promise<ChatSettingsDto> {
    return this.channels.settings(me);
  }

  /** Do not disturb. */
  @Patch('settings/mine')
  quiet(@Me() me: Principal, @Body() dto: UpdateChatSettingsDto): Promise<ChatSettingsDto> {
    return this.channels.quiet(me, dto.quietMinutes);
  }

  @Get('channels/:id')
  get(@Me() me: Principal, @Id() id: string): Promise<ChannelDto> {
    return this.channels.get(me, id);
  }

  @Patch('channels/:id')
  update(@Me() me: Principal, @Id() id: string, @Body() dto: UpdateChannelDto): Promise<ChannelDto> {
    return this.channels.update(me, id, dto);
  }

  @Post('channels/:id/join') @HttpCode(200)
  join(@Me() me: Principal, @Id() id: string): Promise<ChannelDto> {
    return this.channels.join(me, id);
  }

  @Patch('channels/:id/mine') @HttpCode(204)
  async mute(@Me() me: Principal, @Id() id: string, @Body() dto: MyChannelDto): Promise<void> {
    await this.channels.mute(me, id, dto.muted);
  }

  @Post('channels/:id/read') @HttpCode(204)
  async read(@Me() me: Principal, @Id() id: string, @Body() dto: ReadDto): Promise<void> {
    await this.channels.read(me, id, dto.seq);
  }

  /** Adds someone, or changes their role. */
  @Post('channels/:id/members') @HttpCode(200)
  setMember(@Me() me: Principal, @Id() id: string, @Body() dto: SetChannelMemberDto): Promise<ChannelDto> {
    return this.channels.setMember(me, id, dto);
  }

  /** Takes someone out, or leaves when it is the caller. */
  @Delete('channels/:id/members/:userId') @HttpCode(204)
  async removeMember(@Me() me: Principal, @Id() id: string, @Id('userId') userId: string): Promise<void> {
    await this.channels.removeMember(me, id, userId);
  }

  @Get('channels/:id/messages')
  list(@Me() me: Principal, @Id() id: string, @Query() query: MessageQuery): Promise<MessageListDto> {
    return this.messages.list(me, id, query);
  }

  @Post('channels/:id/messages')
  send(@Me() me: Principal, @Id() id: string, @Body() dto: SendMessageDto): Promise<MessageDto> {
    return this.messages.send(me, id, dto);
  }

  @Get('channels/:id/messages/:messageId')
  message(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string): Promise<MessageDto> {
    return this.messages.get(me, id, messageId);
  }

  @Patch('channels/:id/messages/:messageId')
  edit(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string, @Body() dto: EditMessageDto): Promise<MessageDto> {
    return this.messages.edit(me, id, messageId, dto.body);
  }

  @Delete('channels/:id/messages/:messageId') @HttpCode(204)
  async remove(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string): Promise<void> {
    await this.messages.remove(me, id, messageId);
  }

  @Post('channels/:id/messages/:messageId/reactions') @HttpCode(200)
  react(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string, @Body() dto: ReactDto): Promise<MessageDto> {
    return this.messages.react(me, id, messageId, dto.emoji, dto.on);
  }

  @Post('channels/:id/messages/:messageId/pin') @HttpCode(200)
  pin(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string, @Body() dto: FlagDto): Promise<MessageDto> {
    return this.messages.pin(me, id, messageId, dto.on);
  }

  @Post('channels/:id/messages/:messageId/save') @HttpCode(200)
  save(@Me() me: Principal, @Id() id: string, @Id('messageId') messageId: string, @Body() dto: FlagDto): Promise<MessageDto> {
    return this.messages.save(me, id, messageId, dto.on);
  }
}
