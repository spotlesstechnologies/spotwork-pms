import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export const SHIFT_WARNINGS = ['LEAVE', 'HOLIDAY', 'REST'] as const;
export type ShiftWarning = (typeof SHIFT_WARNINGS)[number];

export class ShiftWeekQuery extends PageQuery {
  /** Any day of the week. */
  @IsDay()
  day: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class ShiftDto {
  id: string;
  /** Null when it is still open. */
  person: PersonRefDto | null;
  organisationId: string;
  organisation: string;
  departmentId: string | null;
  department: string | null;
  day: Date;
  /** Since midnight, in the company's time. */
  startMinute: number;
  /** Above 1440 when it ends on the next day. */
  endMinute: number;
  breakMinutes: number;
  name: string;
  note: string;
  /** Before that, only those who plan see it. */
  published: boolean;
}

export class PlannedShiftDto extends ShiftDto {
  @ApiProperty({ enum: SHIFT_WARNINGS, enumName: 'ShiftWarning', isArray: true })
  warnings: ShiftWarning[];
  /** Who would take it, while it is open. */
  offers: PersonRefDto[];
}

export class ShiftDayDto {
  day: Date;
  holiday: string | null;
}

export class PersonShiftsDto {
  person: PersonRefDto;
  shifts: PlannedShiftDto[];
  /** Days of agreed leave in this week. */
  leave: Date[];
  /** Without breaks. */
  minutes: number;
}

export class ShiftWeekDto {
  days: ShiftDayDto[];
  items: PersonShiftsDto[];
  total: number;
  page: number;
  pageSize: number;
  open: PlannedShiftDto[];
  /** Not published yet, of everyone the caller plans for. */
  drafts: number;
  canPlanOpen: boolean;
}

export class OpenShiftDto extends ShiftDto {
  offered: boolean;
}

export class MyShiftsDto {
  items: ShiftDto[];
  total: number;
  open: OpenShiftDto[];
}

export class ShiftRangeQuery {
  @IsDay()
  from: string;

  /** Included. At most 62 days after `from`. */
  @IsDay()
  to: string;
}

export class ShiftListDto {
  items: ShiftDto[];
  total: number;
}

class ShiftTimesDto {
  @IsInt() @Min(0) @Max(1439)
  startMinute: number;

  @IsInt() @Min(1) @Max(2879)
  endMinute: number;

  @IsInt() @Min(0) @Max(240)
  breakMinutes: number;

  @Trim() @IsString() @Length(1, 60)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}

export class CreateShiftsDto extends ShiftTimesDto {
  /** Leave out for an open shift. */
  @IsOptional() @IsUUID()
  userId?: string;

  /** For an open shift. */
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(31) @ArrayUnique() @IsDay({ each: true })
  days: string[];
}

export class UpdateShiftDto {
  /** Null makes it an open shift. */
  @NullableOptional() @IsUUID()
  userId?: string | null;

  @OptionalNotNull() @IsDay()
  day?: string;

  @OptionalNotNull() @IsInt() @Min(0) @Max(1439)
  startMinute?: number;

  @OptionalNotNull() @IsInt() @Min(1) @Max(2879)
  endMinute?: number;

  @OptionalNotNull() @IsInt() @Min(0) @Max(240)
  breakMinutes?: number;

  @OptionalNotNull() @Trim() @IsString() @Length(1, 60)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(300)
  note?: string;
}

export class PublishShiftsDto {
  @IsDay()
  day: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class PublishedShiftsDto {
  shifts: number;
  people: number;
}

export class CopyShiftsDto {
  /** Any day of the week to copy from. */
  @IsDay()
  from: string;

  @IsDay()
  to: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class CopiedShiftsDto {
  made: number;
  /** Because of leave, or another shift at that time. */
  skipped: number;
}

export class OfferShiftDto {
  @IsBoolean()
  offer: boolean;
}
