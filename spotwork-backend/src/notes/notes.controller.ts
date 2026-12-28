import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { BookmarkListDto, CreateBookmarkDto, CreateNoteDto, NotebookListDto, NoteDto, NotePageDto, NoteQuery, SaveNotebookDto, SaveNoteDto, ShareNoteDto } from './notes.dto.js';
import { NotesService } from './notes.service.js';

/** Everyone's own. No permission opens the notes of someone else. */
@ApiTags('Notes')
@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: NoteQuery): Promise<NotePageDto> {
    return this.notes.list(me, query);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateNoteDto): Promise<NoteDto> {
    return this.notes.create(me, dto);
  }

  @Get('notebooks')
  notebooks(@Me() me: Principal): Promise<NotebookListDto> {
    return this.notes.notebooks(me);
  }

  @Post('notebooks')
  createNotebook(@Me() me: Principal, @Body() dto: SaveNotebookDto): Promise<NotebookListDto> {
    return this.notes.createNotebook(me, dto.name);
  }

  @Patch('notebooks/:id')
  renameNotebook(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveNotebookDto): Promise<NotebookListDto> {
    return this.notes.renameNotebook(me, id, dto.name);
  }

  @Delete('notebooks/:id') @HttpCode(204)
  removeNotebook(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notes.removeNotebook(me, id);
  }

  @Get('bookmarks')
  bookmarks(@Me() me: Principal): Promise<BookmarkListDto> {
    return this.notes.bookmarks(me);
  }

  @Post('bookmarks')
  addBookmark(@Me() me: Principal, @Body() dto: CreateBookmarkDto): Promise<BookmarkListDto> {
    return this.notes.addBookmark(me, dto);
  }

  @Delete('bookmarks/:id') @HttpCode(204)
  removeBookmark(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notes.removeBookmark(me, id);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<NoteDto> {
    return this.notes.get(me, id);
  }

  @Patch(':id')
  save(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveNoteDto): Promise<NoteDto> {
    return this.notes.save(me, id, dto);
  }

  /** Into the bin, and from the bin for good. Someone it is shared with only stops reading it. */
  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notes.remove(me, id);
  }

  @Post(':id/restore') @HttpCode(200)
  restore(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<NoteDto> {
    return this.notes.restore(me, id);
  }

  @Post(':id/shares') @HttpCode(200)
  share(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareNoteDto): Promise<NoteDto> {
    return this.notes.share(me, id, dto);
  }
}
