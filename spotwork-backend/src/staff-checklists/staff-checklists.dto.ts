import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { StaffChecklistKind, StaffStepWho } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

const kind = () => ApiProperty({ enum: StaffChecklistKind, enumName: 'StaffChecklistKind' });
const who = () => ApiProperty({ enum: StaffStepWho, enumName: 'StaffStepWho' });

export class StaffChecklistQuery extends PageQuery {
  /** Finished ones instead of those going on. */
  @IsOptional() @IsIn(['true', 'false'])
  closed?: 'true' | 'false';

  @IsOptional() @IsUUID()
  userId?: string;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class StaffStepDto {
  id: string;
  title: string;
  detail: string;
  /** Null when that person is no longer known. */
  assignee: PersonRefDto | null;
  dueDate: Date;
  doneAt: Date | null;
  doneBy: PersonRefDto | null;
  note: string;
}

export class StaffChecklistSummaryDto {
  id: string;
  @kind()
  kind: StaffChecklistKind;
  person: PersonRefDto | null;
  /** The first or the last day. */
  day: Date;
  /** Who looks after it, and gets the steps of HR. */
  owner: PersonRefDto | null;
  closedAt: Date | null;
  total: number;
  done: number;
  overdue: number;
}

export class StaffChecklistPageDto {
  items: StaffChecklistSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class StaffChecklistDto extends StaffChecklistSummaryDto {
  steps: StaffStepDto[];
}

export class MyStaffStepDto extends StaffStepDto {
  @kind()
  kind: StaffChecklistKind;
  /** Null when the step is about the reader. */
  about: PersonRefDto | null;
  day: Date;
}

export class LeavingReportDto {
  checklistId: string;
  person: PersonRefDto | null;
  day: Date;
}

export class MyStaffStepsDto {
  items: MyStaffStepDto[];
  total: number;
  /** People who report to the reader and are leaving. */
  leaving: LeavingReportDto[];
}

export class StartStaffChecklistDto {
  @IsUUID()
  userId: string;

  @kind() @IsEnum(StaffChecklistKind)
  kind: StaffChecklistKind;

  @IsDay()
  day: string;
}

export class UpdateStaffChecklistDto {
  /** Steps that are not done move along with it. */
  @OptionalNotNull() @IsDay()
  day?: string;

  @OptionalNotNull() @IsBoolean()
  closed?: boolean;
}

export class AddStaffStepDto {
  @Trim() @IsString() @Length(2, 120)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  detail?: string;

  @IsUUID()
  assigneeId: string;

  @IsDay()
  dueDate: string;
}

export class UpdateStaffStepDto {
  @OptionalNotNull() @IsBoolean()
  done?: boolean;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  note?: string;

  /** Only for those who look after the checklist, like the date. */
  @OptionalNotNull() @IsUUID()
  assigneeId?: string;

  @OptionalNotNull() @IsDay()
  dueDate?: string;
}

export class TemplateStepDto {
  @Trim() @IsString() @Length(2, 120)
  title: string;

  @Trim() @IsString() @MaxLength(500)
  detail: string;

  @who() @IsEnum(StaffStepWho)
  who: StaffStepWho;

  /** For SOMEONE only. */
  @NullableOptional() @IsUUID()
  someoneId?: string | null;

  /** Before (below zero) or after the first or last day. */
  @IsInt() @Min(-180) @Max(365)
  days: number;
}

export class StaffTemplateQuery {
  @IsUUID()
  organisationId: string;

  @kind() @IsEnum(StaffChecklistKind)
  kind: StaffChecklistKind;
}

export class SaveStaffTemplateDto extends StaffTemplateQuery {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => TemplateStepDto)
  steps: TemplateStepDto[];
}

export class StaffTemplateDto {
  steps: TemplateStepDto[];
  /** The company it was written for. Null for the one SpotWork comes with. */
  from: string | null;
  canChange: boolean;
}

export class HandoverProjectDto {
  id: string;
  key: string;
  name: string;
}

export class HandoverEquipmentDto {
  id: string;
  tag: string;
  name: string;
}

/** What someone leaves behind. Of what the reader may not see there is only a number. */
export class HandoverDto {
  person: PersonRefDto | null;
  day: Date;
  reports: PersonRefDto[];
  hiddenReports: number;
  projects: HandoverProjectDto[];
  hiddenProjects: number;
  openTasks: number;
  hiddenTasks: number;
  /** What they have to give back. */
  equipment: HandoverEquipmentDto[];
  /** Requests that wait for their decision. */
  requests: number;
  /** Automations that run with their rights, and stop with them. */
  automations: number;
}

export class HandOverDto {
  @IsUUID()
  toId: string;

  @IsBoolean()
  reports: boolean;

  @IsBoolean()
  projects: boolean;

  @IsBoolean()
  tasks: boolean;
}

export class NotHandedOverDto {
  what: string;
  reason: string;
}

export class HandoverResultDto {
  reports: number;
  projects: number;
  tasks: number;
  left: NotHandedOverDto[];
}
