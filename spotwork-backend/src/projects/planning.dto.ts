import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { LabelColour } from '../generated/prisma/client.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { TaskCardDto, TaskProjectDto } from './tasks.dto.js';

export class CreateMilestoneDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  description?: string;

  @IsDay()
  dueDate: string;
}

export class UpdateMilestoneDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(1000)
  description?: string;

  @OptionalNotNull() @IsDay()
  dueDate?: string;

  @OptionalNotNull() @IsBoolean()
  completed?: boolean;
}

export class CreateLabelDto {
  @Trim() @IsString() @Length(1, 30)
  name: string;

  @ApiProperty({ enum: LabelColour, enumName: 'LabelColour' })
  @IsEnum(LabelColour)
  colour: LabelColour;
}

export class UpdateLabelDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 30)
  name?: string;

  @ApiProperty({ enum: LabelColour, enumName: 'LabelColour', required: false })
  @OptionalNotNull() @IsEnum(LabelColour)
  colour?: LabelColour;
}

export class CalendarQuery {
  @IsDay()
  from: string;

  /** Included. At most 62 days after `from`. */
  @IsDay()
  to: string;

  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;

  /** Only the caller's own tasks, and the milestones of projects they belong to. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  mine?: boolean;
}

export class CalendarMilestoneDto {
  id: string;
  name: string;
  project: TaskProjectDto;
  dueDate: Date;
  completed: boolean;
  overdue: boolean;
}

/** Tasks sit on their due date. Cancelled tasks are left out. */
export class CalendarDto {
  tasks: TaskCardDto[];
  milestones: CalendarMilestoneDto[];
  /** There were more tasks than one calendar shows. */
  truncated: boolean;
}
