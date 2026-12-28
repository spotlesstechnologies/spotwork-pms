import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { RequestStatus, WorkMode } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class ClockEntryDto {
  id: string;
  startedAt: Date;
  /** Null while it runs, or when the end was forgotten. */
  endedAt: Date | null;
  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode' })
  mode: WorkMode;
}

export class AttendanceDayDto {
  date: Date;
  entries: ClockEntryDto[];
  /** Of the entries that have ended. */
  minutes: number;
  /** By their schedule. 0 on days off, holidays and leave. */
  expectedMinutes: number;
  holiday: string | null;
  onLeave: boolean;
  /** An earlier day with an entry that never ended. */
  unfinished: boolean;
  /** A correction of this day that waits for a decision. */
  correctionId: string | null;
}

export class MyAttendanceDto {
  /** The entry running now. */
  running: ClockEntryDto | null;
  /** Latest first. */
  days: AttendanceDayDto[];
}

export class AttendanceQuery {
  @IsDay()
  from: string;

  /** At most 62 days later. */
  @IsDay()
  to: string;
}

export class AttendanceExportQuery extends AttendanceQuery {
  /** Only people who mainly work in this company. */
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class ClockInDto {
  @ApiProperty({ enum: ['ONSITE', 'REMOTE'] })
  @IsEnum({ ONSITE: 'ONSITE', REMOTE: 'REMOTE' })
  mode: 'ONSITE' | 'REMOTE';
}

export class CorrectedEntryDto extends ClockInDto {
  /** Minutes since midnight, in the company's time. */
  @IsInt() @Min(0) @Max(1439)
  startMinute: number;

  @IsInt() @Min(1) @Max(1440)
  endMinute: number;
}

export class CorrectDayDto {
  /** In the last 60 days. */
  @IsDay()
  date: string;

  /** Everything worked that day. Replaces what is recorded once it is approved. */
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => CorrectedEntryDto)
  entries: CorrectedEntryDto[];

  @Trim() @IsString() @Length(3, 1000)
  reason: string;
}

export class CorrectionDto {
  requestId: string;
}

/** What is known, without a judgement of it. */
export const ATTENDANCE_STATES = ['IN', 'OUT', 'LEAVE', 'HOLIDAY', 'DAY_OFF', 'NOT_CLOCKED_IN'] as const;
export type AttendanceState = (typeof ATTENDANCE_STATES)[number];

export class PersonAttendanceDto {
  person: PersonRefDto;
  @ApiProperty({ enum: ATTENDANCE_STATES, enumName: 'AttendanceState' })
  state: AttendanceState;
  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode', nullable: true })
  mode: WorkMode | null;
  firstIn: Date | null;
  minutes: number;
}

export class TeamAttendanceQuery extends PageQuery {
  @IsDay()
  date: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class PersonAttendancePageDto {
  items: PersonAttendanceDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class TimeTaskDto {
  id: string;
  ref: string;
  title: string;
  projectName: string;
}

export class TimeEntryDto {
  id: string;
  date: Date;
  /** Null for work outside tasks, and for a task the caller can no longer open. */
  task: TimeTaskDto | null;
  note: string;
  minutes: number;
}

export class TimesheetDayDto {
  date: Date;
  minutes: number;
  expectedMinutes: number;
  /** From the attendance of that day, to compare. */
  clockedMinutes: number;
  holiday: string | null;
  onLeave: boolean;
}

export const SHEET_STATES = ['OPEN', 'SENT', 'CHANGES', 'APPROVED'] as const;
export type SheetState = (typeof SHEET_STATES)[number];

export class TimesheetDto {
  person: PersonRefDto | null;
  /** A Monday. */
  weekStart: Date;
  @ApiProperty({ enum: SHEET_STATES, enumName: 'SheetState' })
  state: SheetState;
  requestId: string | null;
  days: TimesheetDayDto[];
  entries: TimeEntryDto[];
  minutes: number;
  expectedMinutes: number;
  canEdit: boolean;
}

export class WeekQuery {
  /** Any day of the week. */
  @IsDay()
  date: string;

  /** Someone the caller looks after. Their own if left out. */
  @IsOptional() @IsUUID()
  userId?: string;
}

export class CreateTimeEntryDto {
  @IsDay()
  date: string;

  @NullableOptional() @IsUUID()
  taskId?: string | null;

  /** What was done. Needed without a task. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;

  @IsInt() @Min(5) @Max(1440)
  minutes: number;
}

export class UpdateTimeEntryDto {
  @OptionalNotNull() @Trim() @IsString() @MaxLength(300)
  note?: string;

  @OptionalNotNull() @IsInt() @Min(5) @Max(1440)
  minutes?: number;
}

export class SendTimesheetDto {
  @IsDay()
  weekStart: string;
}

export class TeamTimesheetsQuery extends PageQuery {
  @IsDay()
  date: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class PersonTimesheetDto {
  person: PersonRefDto;
  @ApiProperty({ enum: SHEET_STATES, enumName: 'SheetState' })
  state: SheetState;
  minutes: number;
  requestId: string | null;
  @ApiProperty({ enum: RequestStatus, enumName: 'RequestStatus', nullable: true })
  requestStatus: RequestStatus | null;
}

export class PersonTimesheetPageDto {
  items: PersonTimesheetDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class PeriodQuery {
  @IsDay()
  from: string;

  /** At most 100 days later. */
  @IsDay()
  to: string;
}
