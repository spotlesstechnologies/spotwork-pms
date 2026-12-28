import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import {
  AddWhiteboardCommentDto,
  BoardTemplateListDto,
  ChangeWhiteboardDto,
  CreateWhiteboardDto,
  JoinWhiteboardDto,
  ResolveCommentDto,
  ShareWhiteboardDto,
  SinceQuery,
  UpdateWhiteboardDto,
  WhiteboardChangesDto,
  WhiteboardCommentListDto,
  WhiteboardDto,
  WhiteboardPageDto,
  WhiteboardQuery,
} from './whiteboards.dto.js';
import { WhiteboardsService } from './whiteboards.service.js';

/** No @RequirePermission: a board is open to whom its owner chose, and the service decides for each. */
@ApiTags('Whiteboards')
@Controller('whiteboards')
export class WhiteboardsController {
  constructor(private readonly boards: WhiteboardsService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: WhiteboardQuery): Promise<WhiteboardPageDto> {
    return this.boards.list(me, query);
  }

  @Get('templates')
  templates(): BoardTemplateListDto {
    return this.boards.templates();
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateWhiteboardDto): Promise<WhiteboardDto> {
    return this.boards.create(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WhiteboardDto> {
    return this.boards.get(me, id);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWhiteboardDto): Promise<WhiteboardDto> {
    return this.boards.update(me, id, dto);
  }

  /** Into the bin, and from the bin for good. */
  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.boards.remove(me, id);
  }

  @Post(':id/restore') @HttpCode(200)
  restore(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WhiteboardDto> {
    return this.boards.restore(me, id);
  }

  @Post(':id/copy')
  copy(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WhiteboardDto> {
    return this.boards.copy(me, id);
  }

  @Post(':id/shares') @HttpCode(200)
  share(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareWhiteboardDto): Promise<WhiteboardDto> {
    return this.boards.share(me, id, dto);
  }

  @Get(':id/changes')
  changes(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() { since }: SinceQuery): Promise<WhiteboardChangesDto> {
    return this.boards.changes(me, id, since);
  }

  @Post(':id/changes') @HttpCode(200)
  change(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeWhiteboardDto): Promise<WhiteboardChangesDto> {
    return this.boards.change(me, id, dto);
  }

  /** From now on the live connection hears of changes and sees the pointers of others. */
  @Post(':id/join') @HttpCode(204)
  join(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: JoinWhiteboardDto): Promise<void> {
    return this.boards.join(me, id, dto.connection);
  }

  @Get(':id/comments')
  comments(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WhiteboardCommentListDto> {
    return this.boards.comments(me, id);
  }

  @Post(':id/comments')
  comment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddWhiteboardCommentDto): Promise<WhiteboardCommentListDto> {
    return this.boards.comment(me, id, dto.body, dto.itemId);
  }

  @Patch(':id/comments/:commentId')
  resolve(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) commentId: string, @Body() dto: ResolveCommentDto): Promise<WhiteboardCommentListDto> {
    return this.boards.resolve(me, id, commentId, dto.resolved);
  }

  @Delete(':id/comments/:commentId') @HttpCode(204)
  removeComment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) commentId: string): Promise<void> {
    return this.boards.removeComment(me, id, commentId);
  }
}
