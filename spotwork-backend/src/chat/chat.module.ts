import { Module } from '@nestjs/common';
import { ChannelsService } from './channels.service.js';
import { ChatController } from './chat.controller.js';
import { MessagesService } from './messages.service.js';

@Module({ controllers: [ChatController], providers: [ChannelsService, MessagesService], exports: [ChannelsService, MessagesService] })
export class ChatModule {}
