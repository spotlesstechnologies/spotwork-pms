import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { KPI_METRICS, type KpiMetric } from '../analytics/metrics.js';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { GoalLevel, GoalOutcome, KpiCadence } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { GOAL_PACES, type GoalPace } from './progress.js';

/** Small enough that a JavaScript number holds two decimals exactly. */
const MOST = 999_999_999_999;
const IsAmount = () => (target: object, key: string) => {
  IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })(target, key);
  Min(-MOST)(target, key);
  Max(MOST)(target, key);
};

export class GoalPlaceDto {
  @ApiProperty({ enum: GoalLevel, enumName: 'GoalLevel' })
  @IsEnum(GoalLevel)
  level: GoalLevel;

  @IsOptional() @IsUUID()
  organisationId?: string;

  /** For a department or team. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  teamId?: string;

  /** For a personal goal. */
  @IsOptional() @IsUUID()
  personId?: string;
}

export class PlaceChoiceDto extends GoalPlaceDto {
  name: string;
}
export class GoalPlacesDto {
  /** Where the caller may set goals. */
  items: PlaceChoiceDto[];
  total: number;
}

export const GOAL_VIEWS = ['MINE', 'COMPANY', 'PEOPLE'] as const;
export type GoalView = (typeof GOAL_VIEWS)[number];
export class ObjectiveQuery extends PageQuery {
  /** MINE are personal or led by the caller, COMPANY those of places, PEOPLE those of people the caller looks after. */
  @ApiProperty({ enum: GOAL_VIEWS })
  @IsIn(GOAL_VIEWS)
  view: GoalView;

  @ApiProperty({ enum: ['OPEN', 'CLOSED'], required: false })
  @IsOptional() @IsIn(['OPEN', 'CLOSED'])
  state: 'OPEN' | 'CLOSED' = 'OPEN';

  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Its own goals, and those of its teams. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  personId?: string;
}

export class KeyResultDto {
  id: string;
  name: string;
  /** Such as "orders" or "%". May be empty. */
  unit: string;
  start: number;
  target: number;
  current: number;
  /** From the start to the target, 0 to 100. */
  progress: number;
  /** Follows the finished share of a project's tasks by itself. */
  automatic: boolean;
  /** Both null when it does not follow a project, or the caller cannot open that. */
  projectId: string | null;
  projectName: string | null;
  lastCheckInAt: Date | null;
}

export class ObjectiveSummaryDto {
  id: string;
  @ApiProperty({ enum: GoalLevel, enumName: 'GoalLevel' })
  level: GoalLevel;
  /** The company, department, team or person it belongs to. */
  placeName: string;
  title: string;
  owner: PersonRefDto | null;
  startDate: Date;
  endDate: Date;
  /** The average of its key results, 0 to 100. */
  progress: number;
  @ApiProperty({ enum: GOAL_PACES, enumName: 'GoalPace' })
  pace: GoalPace;
  keyResults: KeyResultDto[];
  @ApiProperty({ enum: GoalOutcome, enumName: 'GoalOutcome', nullable: true })
  outcome: GoalOutcome | null;
  /** Say how far it has come. */
  canCheckIn: boolean;
}

export class ObjectivePageDto {
  items: ObjectiveSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class CheckInDto {
  id: string;
  keyResultId: string;
  value: number;
  note: string;
  author: PersonRefDto | null;
  createdAt: Date;
}

export class RelatedObjectiveDto {
  id: string;
  title: string;
  placeName: string;
}

export class ObjectiveDto extends ObjectiveSummaryDto {
  why: string;
  closingNote: string;
  closedAt: Date | null;
  /** What it contributes to, if the caller may see that. */
  parent: RelatedObjectiveDto | null;
  /** What contributes to it. */
  children: RelatedObjectiveDto[];
  /** Latest first, at most 100. */
  checkIns: CheckInDto[];
  /** Change what it says. */
  canEdit: boolean;
}

export class KeyResultInputDto {
  /** Leave out for a new one. */
  @IsOptional() @IsUUID()
  id?: string;

  @Trim() @IsString() @Length(2, 200)
  name: string;

  @Trim() @IsString() @MaxLength(20)
  unit: string;

  @IsAmount()
  start: number;

  @IsAmount()
  target: number;

  /** Follow the finished share of this project's tasks, from 0 to 100 percent. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;
}

export class CreateObjectiveDto extends GoalPlaceDto {
  @Trim() @IsString() @Length(3, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  why?: string;

  @IsDay()
  startDate: string;

  @IsDay()
  endDate: string;

  /** Whoever creates it, unless said otherwise. */
  @IsOptional() @IsUUID()
  ownerId?: string;

  @NullableOptional() @IsUUID()
  parentId?: string | null;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => KeyResultInputDto)
  keyResults: KeyResultInputDto[];
}

export class UpdateObjectiveDto {
  @OptionalNotNull() @Trim() @IsString() @Length(3, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  why?: string;

  @OptionalNotNull() @IsDay()
  startDate?: string;

  @OptionalNotNull() @IsDay()
  endDate?: string;

  @OptionalNotNull() @IsUUID()
  ownerId?: string;

  @NullableOptional() @IsUUID()
  parentId?: string | null;

  /** All of them. One left out is deleted, with its history. */
  @OptionalNotNull() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => KeyResultInputDto)
  keyResults?: KeyResultInputDto[];
}

export class CreateCheckInDto {
  @IsUUID()
  keyResultId: string;

  @IsAmount()
  value: number;

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  note?: string;
}

export class CloseObjectiveDto {
  @ApiProperty({ enum: GoalOutcome, enumName: 'GoalOutcome' })
  @IsEnum(GoalOutcome)
  outcome: GoalOutcome;

  /** What was learned. */
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  note?: string;
}

export class KpiQuery extends PageQuery {
  @ApiProperty({ enum: GOAL_VIEWS })
  @IsIn(GOAL_VIEWS)
  view: GoalView;

  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Its own KPIs, and those of its teams. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  personId?: string;
}

export class KpiValueDto {
  /** The first day of the week or month. */
  start: Date;
  /** Null when nothing is known for it. */
  value: number | null;
  note: string;
}

export class KpiDto {
  id: string;
  @ApiProperty({ enum: GoalLevel, enumName: 'GoalLevel' })
  level: GoalLevel;
  placeName: string;
  name: string;
  about: string;
  unit: string;
  owner: PersonRefDto | null;
  @ApiProperty({ enum: KpiCadence, enumName: 'KpiCadence' })
  cadence: KpiCadence;
  target: number;
  lowerIsBetter: boolean;
  /** Set when SpotWork works it out by itself. */
  @ApiProperty({ enum: KPI_METRICS, enumName: 'KpiMetric', nullable: true })
  metric: KpiMetric | null;
  /** The last twelve weeks or months, the current one last. */
  values: KpiValueDto[];
  /** For the last period that is over. Null when nothing is known for it. */
  met: boolean | null;
  canEdit: boolean;
  /** Enter figures. Never for one that is worked out. */
  canRecord: boolean;
}

export class KpiPageDto {
  items: KpiDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class CreateKpiDto extends GoalPlaceDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  about?: string;

  @Trim() @IsString() @MaxLength(20)
  unit: string;

  @ApiProperty({ enum: KpiCadence, enumName: 'KpiCadence' })
  @IsEnum(KpiCadence)
  cadence: KpiCadence;

  @IsAmount()
  target: number;

  @IsBoolean()
  lowerIsBetter: boolean;

  @ApiProperty({ enum: KPI_METRICS, enumName: 'KpiMetric', nullable: true, required: false })
  @NullableOptional() @IsIn(KPI_METRICS)
  metric?: KpiMetric | null;

  @IsOptional() @IsUUID()
  ownerId?: string;
}

export class UpdateKpiDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  about?: string;

  @OptionalNotNull() @IsAmount()
  target?: number;

  @OptionalNotNull() @IsUUID()
  ownerId?: string;
}

export class RecordKpiDto {
  /** Any day of the week or month it is for. */
  @IsDay()
  day: string;

  @IsAmount()
  value: number;

  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
