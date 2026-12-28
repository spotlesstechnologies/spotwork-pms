import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { HrCaseKind } from '../generated/prisma/enums.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export const HR_CASE_STATES = ['OPEN', 'CLOSED', 'EXPIRED'] as const;
export type HrCaseState = (typeof HR_CASE_STATES)[number];

export class HrCaseQuery extends PageQuery {
  @ApiProperty({ enum: HR_CASE_STATES, enumName: 'HrCaseState', required: false })
  @IsOptional() @IsIn(HR_CASE_STATES)
  state?: HrCaseState;

  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class HrCaseSummaryDto {
  id: string;
  number: number;
  title: string;
  @ApiProperty({ enum: HrCaseKind, enumName: 'HrCaseKind' })
  kind: HrCaseKind;
  /** EXPIRED is closed, and past the day until which it is kept. */
  @ApiProperty({ enum: HR_CASE_STATES, enumName: 'HrCaseState' })
  state: HrCaseState;
  about: PersonRefDto | null;
  raisedByThem: boolean;
  onlyNamed: boolean;
  handlers: PersonRefDto[];
  createdAt: Date;
  lastEntryAt: Date | null;
}

export class HrCasePageDto {
  items: HrCaseSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class HrCaseEntryDto {
  id: string;
  author: PersonRefDto | null;
  text: string;
  /** The person it is about reads it too. */
  shared: boolean;
  createdAt: Date;
  files: FileDto[];
}

export class HrCaseDto extends HrCaseSummaryDto {
  outcome: string;
  closedAt: Date | null;
  keepUntil: Date | null;
  /** Oldest first. */
  entries: HrCaseEntryDto[];
  /** Whom it may be given to. */
  possibleHandlers: PersonRefDto[];
}

export class HrReadersDto {
  items: PersonRefDto[];
  total: number;
}

class HrEntryWordsDto {
  @Trim() @IsString() @Length(1, 10_000)
  text: string;

  @IsOptional() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds?: string[];
}

export class CreateHrCaseDto extends HrEntryWordsDto {
  @IsUUID()
  userId: string;

  @ApiProperty({ enum: HrCaseKind, enumName: 'HrCaseKind' })
  @IsEnum(HrCaseKind)
  kind: HrCaseKind;

  @Trim() @IsString() @Length(3, 160)
  title: string;

  /** Then nobody else in HR can open it. The caller is one of them. */
  @IsOptional() @IsBoolean()
  onlyNamed?: boolean;
}

export class UpdateHrCaseDto {
  @ApiProperty({ enum: HrCaseKind, enumName: 'HrCaseKind', required: false })
  @OptionalNotNull() @IsEnum(HrCaseKind)
  kind?: HrCaseKind;

  @OptionalNotNull() @Trim() @IsString() @Length(3, 160)
  title?: string;

  @OptionalNotNull() @IsBoolean()
  onlyNamed?: boolean;

  @OptionalNotNull() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  handlerIds?: string[];
}

export class AddHrEntryDto extends HrEntryWordsDto {
  /** Tells the person, who can read this entry from then on. It cannot be taken back. */
  @IsBoolean()
  shared: boolean;
}

export class CloseHrCaseDto {
  /** Read by HR only. */
  @Trim() @IsString() @Length(1, 4000)
  outcome: string;

  /** It can be deleted after this day. */
  @IsDay()
  keepUntil: string;
}

export class RaiseHrCaseDto extends HrEntryWordsDto {
  @Trim() @IsString() @Length(3, 160)
  title: string;

  /** Only this person in HR reads it. */
  @IsOptional() @IsUUID()
  readerId?: string;
}

export class ReplyHrCaseDto extends HrEntryWordsDto {}

export class MyHrCaseSummaryDto {
  id: string;
  number: number;
  /** Empty unless the caller raised it: HR's own words are not for them. */
  title: string;
  open: boolean;
  createdAt: Date;
  lastEntryAt: Date | null;
}

export class MyHrCasesDto {
  items: MyHrCaseSummaryDto[];
  total: number;
  /** Older ones are left out, whether or not there are any, until the caller proves who they are. */
  hiddenSince: Date | null;
}

export class ChooseReaderDto {
  /** Leave out for everyone in HR who looks after the caller. */
  @IsOptional() @IsUUID()
  readerId?: string;
}

export class MyHrCaseDto extends MyHrCaseSummaryDto {
  /** The one reader the caller chose cannot open it any more. */
  needsReader: boolean;
  /** Those the caller wrote, and those shared with them. */
  entries: HrCaseEntryDto[];
}

export class HrCaseCreatedDto {
  id: string;
}
