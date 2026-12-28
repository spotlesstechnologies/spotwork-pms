import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { ReviewState, ReviewSummary } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { KpiDto, ObjectiveSummaryDto } from './objectives.dto.js';

/** What the records say about a period. It leaves out most of what matters, so nobody is ranked or judged by it. */
export class WorkFactsDto {
  from: Date;
  to: Date;
  finishedTasks: number;
  /** Of those, how many were urgent or high priority. */
  importantTasks: number;
  /** The points of the finished tasks that had any. */
  points: number;
  withDueDate: number;
  onTime: number;
  /** As things stand now. */
  openTasks: number;
  overdueTasks: number;
  /** Open work that cannot go on, which is seldom the person's own doing. */
  blockedTasks: number;
  /** Daily reports that named a blocker. */
  reportedBlockers: number;
  /** Working days of approved leave that began in the period. */
  leaveDays: number;
}

export class LookedAfterDto {
  person: PersonRefDto;
  openGoals: number;
  /** The average of their open goals, 0 to 100. Null without any. */
  progress: number | null;
  lastReviewEnd: Date | null;
  openReviewId: string | null;
}
export class LookedAfterPageDto {
  items: LookedAfterDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class DevelopmentItemDto {
  id: string;
  title: string;
  detail: string;
  dueDate: Date | null;
  doneAt: Date | null;
}
export class SaveDevelopmentItemDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  detail?: string;

  @NullableOptional() @IsDay()
  dueDate?: string | null;
}
export class UpdateDevelopmentItemDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  detail?: string;

  @NullableOptional() @IsDay()
  dueDate?: string | null;

  @OptionalNotNull() @IsBoolean()
  done?: boolean;
}

export class FeedbackDto {
  id: string;
  from: PersonRefDto | null;
  to: PersonRefDto;
  body: string;
  /** Thanks that colleagues can read. Otherwise only the two of them can. */
  public: boolean;
  createdAt: Date;
  canDelete: boolean;
}
export class FeedbackPageDto {
  items: FeedbackDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class FeedbackQuery extends PageQuery {
  /** THANKS are open to colleagues. RECEIVED and GIVEN are the caller's own, private ones included. */
  @ApiProperty({ enum: ['THANKS', 'RECEIVED', 'GIVEN'] })
  @IsIn(['THANKS', 'RECEIVED', 'GIVEN'])
  view: 'THANKS' | 'RECEIVED' | 'GIVEN';
}
export class GiveFeedbackDto {
  @IsUUID()
  toId: string;

  @Trim() @IsString() @Length(2, 2000)
  body: string;

  @IsBoolean()
  public: boolean;
}

export class ReviewSummaryDto {
  id: string;
  person: PersonRefDto;
  reviewer: PersonRefDto;
  startDate: Date;
  endDate: Date;
  @ApiProperty({ enum: ReviewState, enumName: 'ReviewState' })
  state: ReviewState;
  sharedAt: Date | null;
}
export class ReviewPageDto {
  items: ReviewSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class ReviewDto extends ReviewSummaryDto {
  /** In the person's own words. Null to others until it is sent. */
  selfText: string | null;
  selfSentAt: Date | null;
  /** What the reviewer wrote. All null to the person until it is shared. */
  quality: string | null;
  context: string | null;
  strengths: string | null;
  growth: string | null;
  /** Chosen by the reviewer, never worked out. */
  @ApiProperty({ enum: ReviewSummary, enumName: 'ReviewSummary', nullable: true })
  summary: ReviewSummary | null;
  /** As they stood when it was shared, or as they stand now. */
  facts: WorkFactsDto;
  reply: string;
  acknowledgedAt: Date | null;
  canWriteSelf: boolean;
  canWrite: boolean;
  canAcknowledge: boolean;
}
export class StartReviewDto {
  @IsUUID()
  personId: string;

  @IsDay()
  startDate: string;

  @IsDay()
  endDate: string;
}
export class WriteSelfDto {
  @Trim() @IsString() @MaxLength(5000)
  text: string;

  /** Lets the reviewer read it. After that it stays as it is. */
  @IsBoolean()
  send: boolean;
}
export class WriteReviewDto {
  /** How good the work was, with examples. */
  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  quality?: string;

  /** How hard the work was, how much there was, and what stood in the way. */
  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  context?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  strengths?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  growth?: string;

  @ApiProperty({ enum: ReviewSummary, enumName: 'ReviewSummary', nullable: true, required: false })
  @NullableOptional() @IsEnum(ReviewSummary)
  summary?: ReviewSummary | null;
}
export class AcknowledgeDto {
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  reply?: string;
}

export class PeriodDto {
  @IsDay()
  from: string;

  @IsDay()
  to: string;
}

export class PersonPerformanceDto {
  person: PersonRefDto;
  facts: WorkFactsDto;
  objectives: ObjectiveSummaryDto[];
  kpis: KpiDto[];
  development: DevelopmentItemDto[];
  /** Latest first. */
  reviews: ReviewSummaryDto[];
  /** Start a review and set goals. */
  isManager: boolean;
  /** Change the development plan. */
  canPlan: boolean;
}
