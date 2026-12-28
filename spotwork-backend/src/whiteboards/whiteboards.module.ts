import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { WhiteboardsController } from './whiteboards.controller.js';
import { WhiteboardsService } from './whiteboards.service.js';

@Module({ imports: [OrganisationModule], controllers: [WhiteboardsController], providers: [WhiteboardsService] })
export class WhiteboardsModule {}
