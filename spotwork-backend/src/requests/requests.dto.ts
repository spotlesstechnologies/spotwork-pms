import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { ApproverRule, Currency, RequestAction, RequestPurpose, RequestStatus, StepState } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

/** Small enough that a JavaScript number holds every kobo exactly. */
const MAX_AMOUNT = 999_999_999_999.99;

export class RequestStageDto {
  /** Such as "Budget check". */
  name: string;
  @ApiProperty({ enum: ApproverRule, enumName: 'ApproverRule' })
  approver: ApproverRule;
  person: PersonRefDto | null;
}

export class RequestTypeDto {
  id: string;
  name: string;
  description: string;
  organisationId: string;
  organisationName: string;
  @ApiProperty({ enum: RequestPurpose, enumName: 'RequestPurpose' })
  purpose: RequestPurpose;
  /** An amount of money must be given. */
  needsAmount: boolean;
  /** Read only by those taking part in it. */
  confidential: boolean;
  archived: boolean;
  /** In the order they decide. */
  stages: RequestStageDto[];
}

export class StageInputDto {
  @Trim() @IsString() @Length(2, 60)
  name: string;

  @ApiProperty({ enum: ApproverRule, enumName: 'ApproverRule' })
  @IsEnum(ApproverRule)
  approver: ApproverRule;

  /** Needed for PERSON, and refused otherwise. */
  @NullableOptional() @IsUUID()
  personId?: string | null;
}

export class CreateRequestTypeDto {
  /** Staff of this organisation and of those beneath it can use it. */
  @IsUUID()
  organisationId: string;

  @Trim() @IsString() @Length(2, 80)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsBoolean()
  needsAmount?: boolean;

  @IsOptional() @IsBoolean()
  confidential?: boolean;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => StageInputDto)
  stages: StageInputDto[];
}

/** Requests already sent keep the approvers they were given. */
export class UpdateRequestTypeDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  description?: string;

  @OptionalNotNull() @IsBoolean()
  needsAmount?: boolean;

  @OptionalNotNull() @IsBoolean()
  confidential?: boolean;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;

  @OptionalNotNull() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => StageInputDto)
  stages?: StageInputDto[];
}

export class RequestTypeListDto {
  items: RequestTypeDto[];
  total: number;
}

class RequestWordsDto {
  @Trim() @IsString() @Length(3, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(10_000)
  details?: string;

  @NullableOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(MAX_AMOUNT)
  amount?: number | null;

  /** Naira if left out. */
  @ApiProperty({ enum: Currency, enumName: 'Currency', required: false })
  @IsOptional() @IsEnum(Currency)
  currency?: Currency;

  @NullableOptional() @IsDay()
  neededBy?: string | null;

  /** Files the caller has uploaded and not used yet. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds?: string[];
}

export class CreateRequestDto extends RequestWordsDto {
  @IsUUID()
  typeId: string;

  /** The work it is about, such as EAT-12. */
  @NullableOptional() @Trim() @IsString() @MaxLength(24)
  taskRef?: string | null;
}

/** Answers a request for changes. It goes through every stage again. */
export class ResubmitRequestDto extends RequestWordsDto {}

export class RequestQuery extends PageQuery {
  /** Waiting for the caller, sent by them, decided by them, or everything they may see. */
  @IsOptional() @IsIn(['waiting', 'mine', 'decided', 'all'])
  view: 'waiting' | 'mine' | 'decided' | 'all' = 'waiting';

  @ApiProperty({ enum: RequestStatus, enumName: 'RequestStatus', required: false })
  @IsOptional() @IsEnum(RequestStatus)
  status?: RequestStatus;

  @IsOptional() @IsUUID()
  typeId?: string;
}

export class RequestSummaryDto {
  id: string;
  number: number;
  title: string;
  typeName: string;
  @ApiProperty({ enum: RequestPurpose, enumName: 'RequestPurpose' })
  purpose: RequestPurpose;
  requester: PersonRefDto | null;
  @ApiProperty({ enum: RequestStatus, enumName: 'RequestStatus' })
  status: RequestStatus;
  amount: number | null;
  @ApiProperty({ enum: Currency, enumName: 'Currency', nullable: true })
  currency: Currency | null;
  neededBy: Date | null;
  /** Who must act next. Null once it is decided. */
  waitingFor: PersonRefDto | null;
  submittedAt: Date;
  decidedAt: Date | null;
}

export class RequestPageDto {
  items: RequestSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class RequestStepDto {
  name: string;
  approver: PersonRefDto | null;
  @ApiProperty({ enum: StepState, enumName: 'StepState' })
  state: StepState;
  /** Differs from the approver when someone stood in for them. */
  decidedBy: PersonRefDto | null;
  decidedAt: Date | null;
}

export class RequestEventDto {
  id: string;
  actor: PersonRefDto | null;
  @ApiProperty({ enum: RequestAction, enumName: 'RequestAction' })
  action: RequestAction;
  /** Whoever it was passed to, or was decided for. */
  other: PersonRefDto | null;
  note: string;
  createdAt: Date;
}

export class RequestTaskDto {
  ref: string;
  title: string;
}

export class RequestDto extends RequestSummaryDto {
  details: string;
  typeId: string | null;
  task: RequestTaskDto | null;
  confidential: boolean;
  /** Goes up with every change, so nobody decides on something they have not read. */
  version: number;
  steps: RequestStepDto[];
  files: FileDto[];
  /** Oldest first, and never changed. */
  history: RequestEventDto[];
  /** The caller may approve, reject or ask for changes. */
  canDecide: boolean;
  /** Set when the caller would decide in the place of a colleague. */
  standingInFor: PersonRefDto | null;
  canEscalate: boolean;
  /** The caller may give it to another approver. */
  canReassign: boolean;
  canResubmit: boolean;
  canWithdraw: boolean;
}

export class DecideRequestDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'CHANGES'] })
  @IsIn(['APPROVE', 'REJECT', 'CHANGES'])
  decision: 'APPROVE' | 'REJECT' | 'CHANGES';

  /** Needed unless it is approved. */
  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  note?: string;

  /** The version that was read. */
  @IsInt() @Min(1)
  version: number;
}

export class EscalateRequestDto {
  @Trim() @IsString() @Length(3, 5000)
  note: string;

  @IsInt() @Min(1)
  version: number;
}

export class ReassignRequestDto extends EscalateRequestDto {
  @IsUUID()
  personId: string;
}

export class RequestNoteDto {
  @Trim() @IsString() @Length(1, 5000)
  note: string;
}

export class RequestCountsDto {
  /** Waiting for the caller, as approver or standing in. */
  waiting: number;
  /** The caller's own, not decided yet. */
  mine: number;
  /** The caller's own, sent back for changes. */
  changes: number;
}

export class DelegationDto {
  id: string;
  /** Who decides meanwhile. */
  person: PersonRefDto | null;
  startDate: Date;
  endDate: Date;
}

export class DelegationsDto {
  /** Arranged by the caller, today's and later ones. */
  mine: DelegationDto[];
  /** Colleagues the caller decides for today. */
  standingInFor: PersonRefDto[];
  /** Who could stand in: their manager, those who share that manager or report to them, and their department. */
  candidates: PersonRefDto[];
}

export class CreateDelegationDto {
  @IsUUID()
  personId: string;

  @IsDay()
  startDate: string;

  @IsDay()
  endDate: string;
}
