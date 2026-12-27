import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PersonRefDto } from '../common/person.dto.js';
import { Frequency, TaskPriority } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class RecurringTaskDto {
  id: string;
  title: string;
  description: string;
  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority' })
  priority: TaskPriority;
  @ApiProperty({ enum: Frequency, enumName: 'Frequency' })
  frequency: Frequency;
  every: number;
  startDate: Date;
  endDate: Date | null;
  /** When the next task will be created. Null once it has ended. */
  nextDate: Date | null;
  /** How long after it is created each task is due. Null for no due date. */
  dueInDays: number | null;
  paused: boolean;
  assignees: PersonRefDto[];
}

export class RecurringTaskListDto {
  items: RecurringTaskDto[];
  total: number;
}

export class CreateRecurringTaskDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(20_000)
  description?: string;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @IsOptional() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiProperty({ enum: Frequency, enumName: 'Frequency' })
  @IsEnum(Frequency)
  frequency: Frequency;

  /** Every so many days, weeks or months. Must be 1 for WEEKDAYS. */
  @IsOptional() @IsInt() @Min(1) @Max(12)
  every?: number;

  /** Today or later. A task is created at once when it is today. */
  @IsDay()
  startDate: string;

  /** Included. */
  @NullableOptional() @IsDay()
  endDate?: string | null;

  @NullableOptional() @IsInt() @Min(0) @Max(365)
  dueInDays?: number | null;

  /** Must be managers or members of the project. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  assigneeIds?: string[];
}

/** Applies to tasks created from now on. */
export class UpdateRecurringTaskDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(20_000)
  description?: string;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @OptionalNotNull() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiProperty({ enum: Frequency, enumName: 'Frequency', required: false })
  @OptionalNotNull() @IsEnum(Frequency)
  frequency?: Frequency;

  @OptionalNotNull() @IsInt() @Min(1) @Max(12)
  every?: number;

  @OptionalNotNull() @IsDay()
  startDate?: string;

  @NullableOptional() @IsDay()
  endDate?: string | null;

  @NullableOptional() @IsInt() @Min(0) @Max(365)
  dueInDays?: number | null;

  @OptionalNotNull() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  assigneeIds?: string[];

  /** Days that pass while it is paused are skipped. */
  @OptionalNotNull() @IsBoolean()
  paused?: boolean;
}
