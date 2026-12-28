import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { LabelColour, StatusCategory, TaskPriority, TaskType } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export const TASK_STATES = ['OPEN', 'OVERDUE', 'UNASSIGNED', 'CLOSED', 'DUE_TODAY', 'UPCOMING', 'KEPT', 'COMPLETED', 'IN_PROGRESS', 'PENDING', 'BLOCKED'] as const;
export type TaskState = (typeof TASK_STATES)[number];
export const TASK_DUE = ['NEXT_7_DAYS', 'LAST_7_DAYS', 'OVERDUE'] as const;
export type TaskDue = (typeof TASK_DUE)[number];
export const TASK_SORTS = ['DUE', 'PRIORITY', 'NEWEST', 'TITLE'] as const;
export type TaskSort = (typeof TASK_SORTS)[number];
export const TASK_GROUPINGS = ['PROJECT', 'STATUS', 'PRIORITY'] as const;
export type TaskGrouping = (typeof TASK_GROUPINGS)[number];
const GROUPS = ['COMPLETED', 'IN_PROGRESS', 'PENDING', 'BLOCKED'] as const;

export class TaskSummaryQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;

  @IsOptional() @IsUUID()
  assigneeId?: string;

  /** Only tasks given to someone who works in this department. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  /** By the date a task is due. NEXT_7_DAYS and LAST_7_DAYS both include today; OVERDUE covers open tasks only. */
  @ApiProperty({ enum: TASK_DUE, enumName: 'TaskDue', required: false })
  @IsOptional() @IsIn(TASK_DUE)
  due?: TaskDue;
}

export class TaskGroupCountDto {
  @ApiProperty({ enum: GROUPS, enumName: 'TaskGroup' })
  group: (typeof GROUPS)[number];
  count: number;
}

export class TaskSummaryDto {
  /** Each task is in one group. Groups without tasks are left out. */
  items: TaskGroupCountDto[];
  /** The sum of the groups. Cancelled tasks are not counted. */
  total: number;
  overdue: number;
  dueToday: number;
  /** In the last seven days, and in the seven before. */
  completedLately: number;
  completedBefore: number;
  createdLately: number;
}

export class WorkActivityQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;

  /** Only what happened to this person's tasks. */
  @IsOptional() @IsUUID()
  assigneeId?: string;

  /** Only tasks given to someone who works in this department. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  /** By the date a task is due. NEXT_7_DAYS and LAST_7_DAYS both include today; OVERDUE covers open tasks only. */
  @ApiProperty({ enum: TASK_DUE, enumName: 'TaskDue', required: false })
  @IsOptional() @IsIn(TASK_DUE)
  due?: TaskDue;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20)
  page: number = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  pageSize: number = 25;
}

export class TaskQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;

  @IsOptional() @IsUUID()
  assigneeId?: string;

  @IsOptional() @IsUUID()
  creatorId?: string;

  /** Only tasks given to someone who works in this department. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  /** By the date a task is due. NEXT_7_DAYS and LAST_7_DAYS both include today; OVERDUE covers open tasks only. */
  @ApiProperty({ enum: TASK_DUE, enumName: 'TaskDue', required: false })
  @IsOptional() @IsIn(TASK_DUE)
  due?: TaskDue;

  /**
   * COMPLETED, IN_PROGRESS, PENDING and BLOCKED never overlap, and together make KEPT: all but cancelled tasks.
   * OVERDUE, UNASSIGNED, DUE_TODAY and UPCOMING (the seven days after today) cover open tasks only. Omit for every task.
   */
  @ApiProperty({ enum: TASK_STATES, enumName: 'TaskState', required: false })
  @IsOptional() @IsIn(TASK_STATES)
  state?: TaskState;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @IsOptional() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional() @IsUUID()
  milestoneId?: string;

  @IsOptional() @IsUUID()
  labelId?: string;

  /** Includes the subtasks of tasks in the sprint. The same goes for epics and releases. */
  @IsOptional() @IsUUID()
  sprintId?: string;

  @IsOptional() @IsUUID()
  epicId?: string;

  @IsOptional() @IsUUID()
  releaseId?: string;

  /** Only tasks the caller watches. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  watching?: boolean;

  /** Soonest due first when left out. */
  @ApiProperty({ enum: TASK_SORTS, enumName: 'TaskSort', required: false })
  @IsOptional() @IsIn(TASK_SORTS)
  sort?: TaskSort;

  /** Keeps tasks with the same project, status or priority together. */
  @ApiProperty({ enum: TASK_GROUPINGS, enumName: 'TaskGrouping', required: false })
  @IsOptional() @IsIn(TASK_GROUPINGS)
  group?: TaskGrouping;
}

export class TaskSprintDto {
  id: string;
  name: string;
}

export class TaskEpicDto {
  id: string;
  name: string;
}

export class TaskReleaseDto {
  id: string;
  name: string;
}

export class TaskMilestoneDto {
  id: string;
  name: string;
}

export class TaskLabelDto {
  id: string;
  name: string;
  @ApiProperty({ enum: LabelColour, enumName: 'LabelColour' })
  colour: LabelColour;
}

export class TaskStatusRefDto {
  id: string;
  name: string;
  @ApiProperty({ enum: StatusCategory, enumName: 'StatusCategory' })
  category: StatusCategory;
}

export class TaskLinkDto {
  id: string;
  /** Such as EAT-142. */
  ref: string;
  title: string;
  status: TaskStatusRefDto;
}

export class TaskProjectDto {
  id: string;
  key: string;
  name: string;
  colour: string;
}

export class TaskCardDto extends TaskLinkDto {
  project: TaskProjectDto;
  @ApiProperty({ enum: TaskType, enumName: 'TaskType' })
  type: TaskType;
  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority' })
  priority: TaskPriority;
  dueDate: Date | null;
  overdue: boolean;
  assignees: PersonRefDto[];
  milestone: TaskMilestoneDto | null;
  labels: TaskLabelDto[];
  /** Relative size. Always null on subtasks. */
  points: number | null;
  /** A subtask is in its main task's sprint. */
  sprint: TaskSprintDto | null;
  /** As with sprints, a subtask has those of its main task. */
  epic: TaskEpicDto | null;
  release: TaskReleaseDto | null;
  /** Reference of the task this is part of. */
  parentRef: string | null;
  subtaskCount: number;
  subtasksDone: number;
  commentCount: number;
  checklistCount: number;
  checklistDone: number;
  /** Something it depends on is unfinished. */
  waiting: boolean;
}

export class TaskPageDto {
  items: TaskCardDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class TaskCommentDto {
  id: string;
  author: PersonRefDto | null;
  body: string;
  /** People named in it as "@First Last". */
  mentions: PersonRefDto[];
  /** The automation that wrote it, if one did. */
  automation: string | null;
  createdAt: Date;
  canDelete: boolean;
}

export class ChecklistItemDto {
  id: string;
  text: string;
  done: boolean;
  doneBy: PersonRefDto | null;
  doneAt: Date | null;
}

export class TaskActivityDto {
  id: string;
  actor: PersonRefDto | null;
  /** What changed: created, status, title, description, assignees, and so on. */
  field: string;
  from: string | null;
  to: string | null;
  /** The automation that did it, if one did. */
  automation: string | null;
  createdAt: Date;
}

export class WorkActivityDto extends TaskActivityDto {
  /** As in a task's history, or "comment", when `to` is the start of it. */
  declare field: string;
  taskRef: string;
  taskTitle: string;
  projectName: string;
  /** The task was moved to a finished status. */
  finished: boolean;
}

export class WorkActivityPageDto {
  /** Newest first. */
  items: WorkActivityDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class TaskFileDto extends FileDto {
  canDelete: boolean;
}

export class TaskDto extends TaskCardDto {
  description: string;
  startDate: Date | null;
  estimateHours: number | null;
  creator: PersonRefDto | null;
  createdAt: Date;
  completedAt: Date | null;
  subtasks: TaskLinkDto[];
  /** Must be finished before this one can be. */
  blockedBy: TaskLinkDto[];
  blocking: TaskLinkDto[];
  comments: TaskCommentDto[];
  /** In the order added. */
  checklist: ChecklistItemDto[];
  /** In the order added. */
  files: TaskFileDto[];
  /** Newest first, at most 100. */
  activity: TaskActivityDto[];
  /** Statuses the workflow allows next. */
  moves: TaskStatusRefDto[];
  /** People following it, whoever is assigned. */
  watchers: PersonRefDto[];
  /** The caller is one of them. */
  watching: boolean;
  /** Created by a repeating task. */
  repeats: boolean;
  canEdit: boolean;
}

export class CreateTaskDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(20_000)
  description?: string;

  @ApiProperty({ enum: TaskType, enumName: 'TaskType', required: false })
  @IsOptional() @IsEnum(TaskType)
  type?: TaskType;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @IsOptional() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  /** A status where work has not begun. Defaults to the first "to do" status. */
  @IsOptional() @IsUUID()
  statusId?: string;

  /** Makes this a subtask. Subtasks cannot have subtasks. */
  @IsOptional() @IsUUID()
  parentId?: string;

  /** Must be managers or members of the project. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  assigneeIds?: string[];

  @NullableOptional() @IsDateString({ strict: true })
  startDate?: string | null;

  @NullableOptional() @IsDateString({ strict: true })
  dueDate?: string | null;

  @NullableOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999)
  estimateHours?: number | null;

  /** One of the project's milestones. */
  @NullableOptional() @IsUUID()
  milestoneId?: string | null;

  /** Labels of this project. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  labelIds?: string[];

  /** Relative size. Not for subtasks. */
  @NullableOptional() @IsInt() @Min(0) @Max(100)
  points?: number | null;

  /** A sprint of this project that is not completed. Not for subtasks. */
  @NullableOptional() @IsUUID()
  sprintId?: string | null;

  /** Not for subtasks. */
  @NullableOptional() @IsUUID()
  epicId?: string | null;

  /** A release that is not out yet. Not for subtasks. */
  @NullableOptional() @IsUUID()
  releaseId?: string | null;
}

export class UpdateTaskDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(20_000)
  description?: string;

  @ApiProperty({ enum: TaskType, enumName: 'TaskType', required: false })
  @OptionalNotNull() @IsEnum(TaskType)
  type?: TaskType;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @OptionalNotNull() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  /** Replaces the whole list. */
  @OptionalNotNull() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  assigneeIds?: string[];

  @NullableOptional() @IsDateString({ strict: true })
  startDate?: string | null;

  @NullableOptional() @IsDateString({ strict: true })
  dueDate?: string | null;

  @NullableOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999)
  estimateHours?: number | null;

  /** One of the project's milestones. */
  @NullableOptional() @IsUUID()
  milestoneId?: string | null;

  /** Replaces the whole list. Labels of this project. */
  @OptionalNotNull() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  labelIds?: string[];

  /** Relative size. Not for subtasks. */
  @NullableOptional() @IsInt() @Min(0) @Max(100)
  points?: number | null;

  /** A sprint of this project that is not completed, or null for the backlog. Not for subtasks. */
  @NullableOptional() @IsUUID()
  sprintId?: string | null;

  /** Not for subtasks. */
  @NullableOptional() @IsUUID()
  epicId?: string | null;

  /** A release that is not out yet. Fixed once the task has gone out. Not for subtasks. */
  @NullableOptional() @IsUUID()
  releaseId?: string | null;
}

export class BulkTasksDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID(undefined, { each: true })
  ids: string[];

  /** For tasks of the project that has this status, where its workflow allows the move. */
  @OptionalNotNull() @IsUUID()
  statusId?: string;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @OptionalNotNull() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  /** Replaces the whole list. */
  @OptionalNotNull() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  assigneeIds?: string[];

  @NullableOptional() @IsDateString({ strict: true })
  dueDate?: string | null;

  @NullableOptional() @IsUUID()
  milestoneId?: string | null;

  /** Main tasks only. */
  @NullableOptional() @IsUUID()
  sprintId?: string | null;

  /** Added to the labels each task has. */
  @OptionalNotNull() @IsUUID()
  addLabelId?: string;
}

export class TaskLeftDto {
  /** Null when there is no such task, or the caller may not see it. */
  ref: string | null;
  reason: string;
}

export class BulkResultDto {
  changed: number;
  /** Tasks that stayed exactly as they were, and why. */
  left: TaskLeftDto[];
}

export class CopyTaskDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  /** Also copies subtasks that were not cancelled. */
  @IsBoolean()
  subtasks: boolean;

  /** Gives the copies to the same people. */
  @IsBoolean()
  assignees: boolean;
}

export class PlanTaskDto {
  /** A sprint of this project that is not completed, or null for the backlog. Omit to change the order only. */
  @NullableOptional() @IsUUID()
  sprintId?: string | null;

  /** Place it above this task. Omit to place it last. */
  @NullableOptional() @IsUUID()
  beforeId?: string | null;
}

export class MoveTaskDto {
  @IsUUID()
  statusId: string;

  /** Place it above this task. Omit to place it last. */
  @NullableOptional() @IsUUID()
  beforeId?: string | null;
}

export class AddCommentDto {
  @Trim() @IsString() @Length(1, 10_000)
  body: string;

  /** Members named in the text as "@First Last". Anyone not in the text is left out. */
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true })
  mentionIds?: string[];
}

export class AddChecklistItemDto {
  @Trim() @IsString() @Length(1, 200)
  text: string;
}

export class UpdateChecklistItemDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 200)
  text?: string;

  @OptionalNotNull() @IsBoolean()
  done?: boolean;
}

export class MentionDto {
  commentId: string;
  /** Start of the comment. */
  excerpt: string;
  author: PersonRefDto | null;
  createdAt: Date;
  seen: boolean;
  taskRef: string;
  taskTitle: string;
  projectName: string;
}

export class MentionPageDto {
  items: MentionDto[];
  total: number;
  unseen: number;
  page: number;
  pageSize: number;
}

export class AddBlockerDto {
  /** Reference of a task in the same project, such as EAT-142. */
  @Trim() @IsString() @MaxLength(24)
  ref: string;
}
