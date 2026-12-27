import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDefined, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateNested } from 'class-validator';
import { TaskPriority } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { TASK_GROUPINGS, TASK_SORTS, TASK_STATES, type TaskGrouping, type TaskSort, type TaskState } from './tasks.dto.js';

const LISTS = ['mine', 'created', 'watching', 'all'] as const;

/** The choices of a list of tasks, under the same names as in GET /tasks. */
export class ViewSettingsDto {
  /** Which list across projects. Left out for the list of a project. */
  @ApiProperty({ enum: LISTS, enumName: 'TaskListName', required: false })
  @IsOptional() @IsIn(LISTS)
  list?: (typeof LISTS)[number];

  @ApiProperty({ enum: TASK_STATES, enumName: 'TaskState', required: false })
  @IsOptional() @IsIn(TASK_STATES)
  state?: TaskState;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @IsOptional() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional() @IsUUID()
  assigneeId?: string;

  @IsOptional() @IsUUID()
  milestoneId?: string;

  @IsOptional() @IsUUID()
  labelId?: string;

  @IsOptional() @IsUUID()
  sprintId?: string;

  @IsOptional() @IsUUID()
  epicId?: string;

  @IsOptional() @IsUUID()
  releaseId?: string;

  @ApiProperty({ enum: TASK_SORTS, enumName: 'TaskSort', required: false })
  @IsOptional() @IsIn(TASK_SORTS)
  sort?: TaskSort;

  @ApiProperty({ enum: TASK_GROUPINGS, enumName: 'TaskGrouping', required: false })
  @IsOptional() @IsIn(TASK_GROUPINGS)
  group?: TaskGrouping;
}

export class SaveViewDto {
  @Trim() @IsString() @Length(1, 60)
  name: string;

  /** Leave out for the lists across projects. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @IsDefined() @ValidateNested() @Type(() => ViewSettingsDto)
  settings: ViewSettingsDto;
}

export class UpdateViewDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 60)
  name?: string;

  @OptionalNotNull() @ValidateNested() @Type(() => ViewSettingsDto)
  settings?: ViewSettingsDto;
}

export class SavedViewDto {
  id: string;
  name: string;
  projectId: string | null;
  settings: ViewSettingsDto;
}

export class SavedViewListDto {
  /** By name. */
  items: SavedViewDto[];
  total: number;
}
