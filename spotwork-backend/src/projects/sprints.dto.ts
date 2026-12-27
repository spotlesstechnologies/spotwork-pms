import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { SPRINT_STATES, type SprintState } from './projects.dto.js';
import { TaskCardDto, TaskProjectDto } from './tasks.dto.js';

/** Points and tasks count main tasks that are not cancelled. */
export class SprintDto {
  id: string;
  name: string;
  goal: string;
  @ApiProperty({ enum: SPRINT_STATES, enumName: 'SprintState' })
  state: SprintState;
  startDate: Date;
  endDate: Date;
  completedAt: Date | null;
  /** What it held when it started. Null while planned. */
  committedPoints: number | null;
  committedTasks: number | null;
  /** As they are now, or as they were when it was completed. */
  totalPoints: number;
  donePoints: number;
  totalTasks: number;
  doneTasks: number;
  /** Tasks without points. Zero once completed. */
  unestimatedTasks: number;
}

/** How the sprint stood at the end of a day, or now for today. */
export class SprintDayDto {
  date: Date;
  totalPoints: number;
  donePoints: number;
  totalTasks: number;
  doneTasks: number;
}

export class SprintReportDto extends SprintDto {
  /** Every day from the first to the last, or to today. Empty while planned. */
  days: SprintDayDto[];
  /** Main tasks, in planned order. Unfinished ones have left a completed sprint. */
  tasks: TaskCardDto[];
}

export class ProjectSprintDto extends SprintDto {
  project: TaskProjectDto;
}

export class SprintListDto {
  /** Running ones first, then planned ones by date. */
  items: ProjectSprintDto[];
  total: number;
}

export class BacklogDto {
  /** Running, then planned by date, then completed with the latest first. */
  sprints: SprintDto[];
  /** Main tasks in planned order: all those in sprints that are not completed, and open ones in none. */
  tasks: TaskCardDto[];
  /** Mean points finished over the last three completed sprints. Null without any. */
  averagePoints: number | null;
}

export class CreateSprintDto {
  @Trim() @IsString() @Length(2, 60)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  goal?: string;

  @IsDay()
  startDate: string;

  /** Its last day. A sprint lasts at most eight weeks. */
  @IsDay()
  endDate: string;
}

export class UpdateSprintDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 60)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  goal?: string;

  /** Fixed once it has started. */
  @OptionalNotNull() @IsDay()
  startDate?: string;

  @OptionalNotNull() @IsDay()
  endDate?: string;
}

export class CompleteSprintDto {
  /** A planned sprint that takes the unfinished tasks. Omit to return them to the backlog. */
  @NullableOptional() @IsUUID()
  moveToSprintId?: string | null;
}
