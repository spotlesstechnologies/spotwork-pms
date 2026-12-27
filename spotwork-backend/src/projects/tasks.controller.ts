import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { AddFilesDto } from '../files/files.dto.js';
import { TaskNotesService } from './task-notes.service.js';
import {
  AddBlockerDto,
  AddChecklistItemDto,
  AddCommentDto,
  BulkResultDto,
  BulkTasksDto,
  CopyTaskDto,
  CreateTaskDto,
  MentionPageDto,
  MoveTaskDto,
  PlanTaskDto,
  TaskCardDto,
  TaskDto,
  TaskPageDto,
  TaskQuery,
  UpdateChecklistItemDto,
  UpdateTaskDto, TaskSummaryDto, TaskSummaryQuery, WorkActivityPageDto, WorkActivityQuery } from './tasks.dto.js';
import { TasksService } from './tasks.service.js';
import { SavedViewDto, SavedViewListDto, SaveViewDto, UpdateViewDto } from './views.dto.js';
import { ViewsService } from './views.service.js';

@ApiTags('Tasks')
@Controller('projects/:projectId')
export class ProjectTasksController {
  constructor(private readonly tasks: TasksService) {}

  /** Every task in board order, leaving out those closed more than 30 days ago. */
  @Get('board')
  board(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string): Promise<TaskCardDto[]> {
    return this.tasks.board(me, projectId);
  }

  @Post('tasks')
  create(
    @Me() me: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskDto> {
    return this.tasks.create(me, projectId, dto);
  }
}

/** As with projects, the service answers only for tasks in projects the caller can see. */
@ApiTags('Tasks')
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly tasks: TasksService,
    private readonly notes: TaskNotesService,
    private readonly views: ViewsService,
  ) {}

  /** Soonest due first, across projects that are not archived. */
  @Get()
  list(@Me() me: Principal, @Query() query: TaskQuery): Promise<TaskPageDto> {
    return this.tasks.list(me, query);
  }

  @Get('summary')
  summary(@Me() me: Principal, @Query() query: TaskSummaryQuery): Promise<TaskSummaryDto> {
    return this.tasks.summary(me, query);
  }

  /** What happened lately in the caller's projects. */
  @Get('activity')
  activity(@Me() me: Principal, @Query() query: WorkActivityQuery): Promise<WorkActivityPageDto> {
    return this.tasks.activity(me, query);
  }

  /** Comments that name the caller, newest first, in projects they can still see. */
  @Get('mentions')
  mentions(@Me() me: Principal, @Query() query: PageQuery): Promise<MentionPageDto> {
    return this.notes.mentions(me, query);
  }

  /** Changes many tasks at once. Those the caller may not change are left, and named with the reason. */
  @Post('bulk') @HttpCode(200)
  bulk(@Me() me: Principal, @Body() dto: BulkTasksDto): Promise<BulkResultDto> {
    return this.tasks.bulk(me, dto);
  }

  /** The caller's own saved lists. */
  @Get('views')
  savedViews(@Me() me: Principal): Promise<SavedViewListDto> {
    return this.views.list(me);
  }

  @Post('views')
  saveView(@Me() me: Principal, @Body() dto: SaveViewDto): Promise<SavedViewDto> {
    return this.views.save(me, dto);
  }

  @Patch('views/:viewId')
  updateView(@Me() me: Principal, @Param('viewId', ParseUUIDPipe) viewId: string, @Body() dto: UpdateViewDto): Promise<SavedViewDto> {
    return this.views.update(me, viewId, dto);
  }

  @Delete('views/:viewId') @HttpCode(204)
  async removeView(@Me() me: Principal, @Param('viewId', ParseUUIDPipe) viewId: string): Promise<void> {
    await this.views.remove(me, viewId);
  }

  /** By id, or by reference such as EAT-142. */
  @Get(':ref')
  get(@Me() me: Principal, @Param('ref') ref: string): Promise<TaskDto> {
    return this.tasks.get(me, ref);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto): Promise<TaskDto> {
    return this.tasks.update(me, id, dto);
  }

  @Post(':id/copy')
  copy(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CopyTaskDto): Promise<TaskDto> {
    return this.tasks.copy(me, id, dto);
  }

  /** Changes status, order, or both. */
  @Post(':id/move') @HttpCode(200)
  move(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveTaskDto): Promise<TaskDto> {
    return this.tasks.move(me, id, dto);
  }

  /** Puts a main task in a sprint or the backlog, and in order there. Its status does not change. */
  @Post(':id/plan') @HttpCode(200)
  plan(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanTaskDto): Promise<TaskDto> {
    return this.tasks.plan(me, id, dto);
  }

  @Post(':id/comments')
  addComment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddCommentDto): Promise<TaskDto> {
    return this.tasks.addComment(me, id, dto);
  }

  @Delete(':id/comments/:commentId') @HttpCode(204)
  async removeComment(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<void> {
    await this.tasks.removeComment(me, id, commentId);
  }

  /** Marks every mention of the caller on this task as seen. */
  @Post(':id/mentions/seen') @HttpCode(204)
  async seen(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.markSeen(me, id);
  }

  /** Follows it, so that it is in the caller's list of watched tasks. */
  @Post(':id/watch') @HttpCode(200)
  watch(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<TaskDto> {
    return this.notes.watch(me, id);
  }

  @Delete(':id/watch') @HttpCode(204)
  async unwatch(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notes.unwatch(me, id);
  }

  @Post(':id/checklist')
  addItem(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddChecklistItemDto): Promise<TaskDto> {
    return this.notes.addItem(me, id, dto.text);
  }

  @Patch(':id/checklist/:itemId')
  updateItem(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ): Promise<TaskDto> {
    return this.notes.updateItem(me, id, itemId, dto);
  }

  @Delete(':id/checklist/:itemId') @HttpCode(204)
  async removeItem(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<void> {
    await this.notes.removeItem(me, id, itemId);
  }

  /** Adds files uploaded with POST /files. */
  @Post(':id/files')
  addFiles(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddFilesDto): Promise<TaskDto> {
    return this.notes.addFiles(me, id, dto.fileIds);
  }

  @Delete(':id/files/:fileId') @HttpCode(204)
  async removeFile(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<void> {
    await this.notes.removeFile(me, id, fileId);
  }

  @Post(':id/blockers')
  addBlocker(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddBlockerDto): Promise<TaskDto> {
    return this.tasks.addBlocker(me, id, dto.ref);
  }

  @Delete(':id/blockers/:blockerId') @HttpCode(204)
  async removeBlocker(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('blockerId', ParseUUIDPipe) blockerId: string,
  ): Promise<void> {
    await this.tasks.removeBlocker(me, id, blockerId);
  }
}
