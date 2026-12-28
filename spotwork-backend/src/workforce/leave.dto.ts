import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { RequestStatus } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class LeaveTypeDto {
  id: string;
  name: string;
  paid: boolean;
  /** Null when there is no limit. */
  daysPerYear: number | null;
  archived: boolean;
}

export class CreateLeaveTypeDto {
  @Trim() @IsString() @Length(2, 60)
  name: string;

  @IsBoolean()
  paid: boolean;

  @NullableOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0.5) @Max(366)
  daysPerYear?: number | null;
}

export class UpdateLeaveTypeDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 60)
  name?: string;

  @OptionalNotNull() @IsBoolean()
  paid?: boolean;

  @NullableOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0.5) @Max(366)
  daysPerYear?: number | null;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}

export class LeaveBalanceDto {
  type: LeaveTypeDto;
  /** Null when there is no limit. In the first year, only for the months worked. */
  allowance: number | null;
  /** Added or taken away by HR. */
  adjusted: number;
  taken: number;
  /** Asked for, and not decided yet. */
  pending: number;
  /** Null when there is no limit. */
  left: number | null;
}

export class LeaveDto {
  id: string;
  person: PersonRefDto | null;
  type: LeaveTypeDto;
  startDate: Date;
  endDate: Date;
  halfDay: boolean;
  /** Working days, without holidays. */
  days: number;
  /** Where it is decided. */
  requestId: string;
  @ApiProperty({ enum: RequestStatus, enumName: 'RequestStatus' })
  status: RequestStatus;
  cancelled: boolean;
  /** The caller may change it, because changes were asked for. */
  canChange: boolean;
  /** Agreed, and it has not begun yet. */
  canCancel: boolean;
}

export class MyLeaveDto {
  year: number;
  balances: LeaveBalanceDto[];
  /** Latest first. */
  leave: LeaveDto[];
}

export class YearQuery {
  /** This year if left out. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(2020) @Max(2100)
  year?: number;
}

export class AskLeaveDto {
  @IsUUID()
  typeId: string;

  @IsDay()
  startDate: string;

  /** In the same year. */
  @IsDay()
  endDate: string;

  /** For one day only. */
  @IsOptional() @IsBoolean()
  halfDay?: boolean;

  /** Read by those who decide, and by HR. */
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  note?: string;
}

export class AwayQuery {
  @IsDay()
  from: string;

  /** At most 62 days later. */
  @IsDay()
  to: string;

  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  departmentId?: string;
}

export class AwayDto {
  person: PersonRefDto;
  startDate: Date;
  endDate: Date;
  halfDay: boolean;
}

export class AwayListDto {
  /** Never says why someone is away. */
  items: AwayDto[];
  total: number;
}

export class PeopleLeaveQuery extends PageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2020) @Max(2100)
  year?: number;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class PersonLeaveDto {
  person: PersonRefDto;
  balances: LeaveBalanceDto[];
}

export class PersonLeavePageDto {
  items: PersonLeaveDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class AdjustLeaveDto {
  @IsUUID()
  userId: string;

  @IsUUID()
  typeId: string;

  @IsInt() @Min(2020) @Max(2100)
  year: number;

  /** Below zero to take days away. */
  @IsNumber({ maxDecimalPlaces: 1 }) @Min(-366) @Max(366)
  days: number;

  /** Kept with it. */
  @Trim() @IsString() @Length(3, 300)
  reason: string;
}

export class HolidayDto {
  id: string;
  date: Date;
  name: string;
}

export class CreateHolidayDto {
  @IsDay()
  date: string;

  @Trim() @IsString() @Length(2, 120)
  name: string;
}

export class WorkScheduleDto {
  id: string;
  name: string;
  /** 0 is Sunday. */
  days: number[];
  /** Minutes since midnight. */
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
  /** For everyone without one of their own. */
  isDefault: boolean;
  people: number;
}

export class SaveScheduleDto {
  @Trim() @IsString() @Length(2, 60)
  name: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  days: number[];

  @IsInt() @Min(0) @Max(1439)
  startMinute: number;

  /** Later the same day. */
  @IsInt() @Min(1) @Max(1440)
  endMinute: number;

  @IsInt() @Min(0) @Max(240)
  breakMinutes: number;

  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class AssignScheduleDto {
  @IsUUID()
  userId: string;

  /** Null for the usual one. */
  @NullableOptional() @IsUUID()
  scheduleId?: string | null;
}

export class WorkforceSetupDto {
  leaveTypes: LeaveTypeDto[];
  /** From this year on, soonest first. */
  holidays: HolidayDto[];
  schedules: WorkScheduleDto[];
  /** The caller may change these. */
  canChange: boolean;
}
