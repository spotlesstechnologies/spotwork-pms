import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { NotesController } from './notes.controller.js';
import { NoteRemindersService } from './note-reminders.service.js';
import { NotesService } from './notes.service.js';

@Module({ imports: [EventsModule], controllers: [NotesController], providers: [NoteRemindersService, NotesService], exports: [NotesService] })
export class NotesModule {}
