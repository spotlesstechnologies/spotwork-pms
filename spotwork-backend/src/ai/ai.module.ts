import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { EventsModule } from '../events/events.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { NotesModule } from '../notes/notes.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { AiClient } from './ai-client.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

@Module({ imports: [ProjectsModule, EventsModule, ReportsModule, KnowledgeModule, NotesModule, ChatModule], controllers: [AiController], providers: [AiClient, AiService] })
export class AiModule {}
