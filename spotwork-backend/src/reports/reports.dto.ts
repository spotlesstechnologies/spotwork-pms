import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsDateString, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { ReportStatus, ReportTaskGroup } from '../generated/prisma/client.js';
import { Trim } from '../organisation/organisation.dto.js';

export class DayQuery {
  @IsDay()
  date: string;
}

export class OverseenDayQuery extends DayQuery {
  /** Where people mainly work. */
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export const REPORT_STATES = ['WAITING', 'CHANGES_REQUESTED', 'APPROVED', 'MISSING', 'BLOCKED'] as const;
export type ReportState = (typeof REPORT_STATES)[number];

export class OverseenPeopleQuery extends PageQuery {
  @IsDay()
  date: string;

  @IsOptional() @IsUUID()
  organisationId?: string;

  /** WAITING for review, MISSING a report, or BLOCKED: the report names a blocker. */
  @ApiProperty({ enum: REPORT_STATES, required: false })
  @IsOptional() @IsIn(REPORT_STATES)
  state?: ReportState;
}

export class ReportSummaryDto {
  id: string;
  date: Date;
  @ApiProperty({ enum: ReportStatus, enumName: 'ReportStatus' })
  status: ReportStatus;
  submittedAt: Date;
  /** First sent after the day it describes. */
  late: boolean;
  hasBlockers: boolean;
}

export class ReportWithAuthorDto extends ReportSummaryDto {
  author: PersonRefDto;
}

export class MyReportsDto {
  items: ReportSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
  /** A report is expected for today and has not been sent. */
  dueToday: boolean;
  /** Working days in the past week without a report. */
  missing: Date[];
  /** Reports by people who report directly to the caller, waiting to be reviewed. */
  waiting: number;
  overseesOthers: boolean;
}

export class WaitingReportsDto {
  /** Oldest first, at most 100. */
  items: ReportWithAuthorDto[];
  total: number;
}

export class ReportTaskDto {
  /** Null when the task no longer exists or the reader cannot open it. */
  taskId: string | null;
  @ApiProperty({ enum: ReportTaskGroup, enumName: 'ReportTaskGroup' })
  group: ReportTaskGroup;
  ref: string;
  title: string;
  projectName: string;
}

export class ReportCommentDto {
  id: string;
  author: PersonRefDto | null;
  body: string;
  createdAt: Date;
}

export class ReportDto extends ReportWithAuthorDto {
  summary: string;
  deliverables: string;
  blockers: string;
  plans: string;
  tasks: ReportTaskDto[];
  /** Tasks in projects the reader has no access to. */
  hiddenTasks: number;
  comments: ReportCommentDto[];
  files: FileDto[];
  reviewer: PersonRefDto | null;
  reviewedAt: Date | null;
  canEdit: boolean;
  canReview: boolean;
}

export class ReportDraftDto {
  date: Date;
  /** What was already sent for that day. */
  report: ReportDto | null;
  /** The caller's tasks as the report would list them. */
  tasks: ReportTaskDto[];
}

export class SubmitReportDto {
  /** Today, or one of the seven days before it. */
  @IsDay()
  date: string;

  @Trim() @IsString() @Length(2, 5000)
  summary: string;

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  deliverables?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  blockers?: string;

  @Trim() @IsString() @Length(2, 5000)
  plans: string;

  /** Tasks the author does not want listed. */
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true })
  leaveOutTaskIds?: string[];

  /** Every file the report should have: those it keeps and those just uploaded. Leave out to change none. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds?: string[];
}

export class ReviewReportDto {
  @ApiProperty({ enum: ['APPROVED', 'CHANGES_REQUESTED'] })
  @IsIn(['APPROVED', 'CHANGES_REQUESTED'])
  decision: 'APPROVED' | 'CHANGES_REQUESTED';

  /** Required when asking for changes. */
  @ValidateIf((o: ReviewReportDto) => o.decision === 'CHANGES_REQUESTED' || Boolean(o.comment))
  @Trim() @IsString() @Length(1, 5000)
  comment?: string;

  /** `submittedAt` of the version that was read. Refused if the author has sent a newer one. */
  @IsDateString()
  submittedAt: string;
}

export class ReportCommentBodyDto {
  @Trim() @IsString() @Length(1, 5000)
  body: string;
}

export class ReportCountsDto {
  /** Everyone expected to report, plus anyone who did anyway. */
  people: number;
  sent: number;
  waiting: number;
  changesRequested: number;
  approved: number;
  missing: number;
  blocked: number;
}

export class OrganisationReportsDto extends ReportCountsDto {
  id: string;
  name: string;
  colour: string;
}

export class BlockerDto {
  reportId: string;
  author: PersonRefDto;
  organisationName: string;
  text: string;
}

/** Each figure equals the total of the people list with the matching state. */
export class ReportDayDto extends ReportCountsDto {
  date: Date;
  byOrganisation: OrganisationReportsDto[];
  /** At most 100. */
  blockers: BlockerDto[];
}

export class PersonDayDto {
  person: PersonRefDto;
  organisationName: string | null;
  /** Null when nothing was sent. */
  report: ReportSummaryDto | null;
}

export class PersonDayPageDto {
  items: PersonDayDto[];
  total: number;
  page: number;
  pageSize: number;
}
