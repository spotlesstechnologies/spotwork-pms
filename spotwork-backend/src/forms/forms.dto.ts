import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FormKind, FormState } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { QUESTION_TYPES, type QuestionType } from './questions.js';

export class QuestionConditionDto {
  /** An earlier question with answers to choose from. */
  @IsString() @Matches(/^[a-z0-9]{1,24}$/)
  questionId: string;

  /** Asked when any of these was chosen. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsString({ each: true }) @MaxLength(200, { each: true })
  answers: string[];
}

export class QuestionDto {
  /** Chosen by whoever writes the form, and kept when a question is moved or reworded. */
  @IsString() @Matches(/^[a-z0-9]{1,24}$/)
  id: string;

  @ApiProperty({ enum: QUESTION_TYPES, enumName: 'QuestionType' })
  @IsIn(QUESTION_TYPES)
  type: QuestionType;

  @Trim() @IsString() @Length(2, 300)
  label: string;

  @Trim() @IsString() @MaxLength(300)
  hint: string;

  @IsBoolean()
  required: boolean;

  /** For CHOICE and CHOICES. */
  @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @Length(1, 200, { each: true })
  options: string[];

  @NullableOptional() @ValidateNested() @Type(() => QuestionConditionDto)
  showIf: QuestionConditionDto | null;
}

export class FormSummaryDto {
  id: string;
  title: string;
  @ApiProperty({ enum: FormKind, enumName: 'FormKind' })
  kind: FormKind;
  @ApiProperty({ enum: FormState, enumName: 'FormState' })
  state: FormState;
  organisationName: string;
  departmentName: string | null;
  anonymous: boolean;
  closesOn: Date | null;
  /** The caller has answered it. Only known for forms that are answered once. */
  answered: boolean;
  canAnswer: boolean;
  canSeeAnswers: boolean;
  /** Null for those who may not see the answers. */
  responses: number | null;
}

export class FormPageDto {
  items: FormSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class FormTypeRefDto {
  id: string;
  name: string;
}

export class FormDto extends FormSummaryDto {
  intro: string;
  organisationId: string;
  departmentId: string | null;
  owner: PersonRefDto | null;
  /** Besides the owner, who else reads the answers. */
  readers: PersonRefDto[];
  /** One answer from each person. */
  oncePerPerson: boolean;
  /** Everyone who answered sees how others did, without names. */
  showResults: boolean;
  /** Each answer becomes a request of this kind. */
  requestType: FormTypeRefDto | null;
  questions: QuestionDto[];
  /** The owner, or whoever runs forms where it belongs. */
  canEdit: boolean;
  /** Alone decides who learns what was answered. */
  isOwner: boolean;
  /** Only until the first answer, so that every answer is to the same questions. */
  canEditQuestions: boolean;
  canSeeResults: boolean;
}

export class FormTemplateDto {
  key: string;
  title: string;
  intro: string;
  @ApiProperty({ enum: FormKind, enumName: 'FormKind' })
  kind: FormKind;
  questionCount: number;
}
export class FormTemplateListDto {
  items: FormTemplateDto[];
  total: number;
  /** Kinds of request that an answer can become. */
  requestTypes: FormTypeRefDto[];
}

export const FORM_VIEWS = ['to_answer', 'managed', 'all'] as const;
export class FormQuery extends PageQuery {
  /** TO_ANSWER: open, and not answered yet by the caller. MANAGED: those whose answers the caller may read. */
  @IsOptional() @IsIn(FORM_VIEWS)
  view: (typeof FORM_VIEWS)[number] = 'to_answer';
}

export class CreateFormDto {
  @Trim() @IsString() @Length(3, 160)
  title: string;

  @ApiProperty({ enum: FormKind, enumName: 'FormKind' })
  @IsEnum(FormKind)
  kind: FormKind;

  /** For everyone who works here or beneath it. */
  @IsUUID()
  organisationId: string;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  /** Starts with the questions of a template. */
  @IsOptional() @IsString() @MaxLength(40)
  template?: string;
}

export class UpdateFormDto {
  @OptionalNotNull() @Trim() @IsString() @Length(3, 160)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  intro?: string;

  @OptionalNotNull() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => QuestionDto)
  questions?: QuestionDto[];

  /** Cannot change once it has been open: people answered on the strength of it. */
  @OptionalNotNull() @IsBoolean()
  anonymous?: boolean;

  @OptionalNotNull() @IsBoolean()
  oncePerPerson?: boolean;

  @OptionalNotNull() @IsBoolean()
  showResults?: boolean;

  /** The last day on which it can be answered. */
  @NullableOptional() @IsDay()
  closesOn?: string | null;

  /** Like showResults and readerIds, only by the owner. */
  @NullableOptional() @IsUUID()
  requestTypeId?: string | null;

  @OptionalNotNull() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  readerIds?: string[];
}

export class ChangeFormStateDto {
  @ApiProperty({ enum: ['OPEN', 'CLOSED'] })
  @IsIn(['OPEN', 'CLOSED'])
  state: 'OPEN' | 'CLOSED';

  /** Tells everyone it is for that it is open. */
  @IsOptional() @IsBoolean()
  tell?: boolean;
}

export class AnswerFormDto {
  /** By the id of the question. Text, a number, a date such as 2027-01-31, or a list of the answers chosen. */
  @ApiProperty({ type: 'object', additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'array', items: { type: 'string' } }] } })
  @IsObject()
  answers: Record<string, unknown>;
}

export class AnsweredDto {
  /** The request it became. */
  requestId: string | null;
}

export class AnswerCountDto {
  answer: string;
  count: number;
}
export class QuestionResultDto {
  questionId: string;
  answered: number;
  counts: AnswerCountDto[];
  average: number | null;
  lowest: number | null;
  highest: number | null;
  /** The latest 100 written answers, without names. Only for those who may read the answers. */
  texts: string[];
}
export class FormResultsDto {
  responses: number;
  /** An anonymous form shows nothing until this many have answered. Null when it shows now. */
  shownFrom: number | null;
  questions: QuestionResultDto[];
}

export class FormResponseDto {
  id: string;
  /** Null when the form is anonymous. */
  person: PersonRefDto | null;
  submittedAt: Date | null;
  requestId: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'array', items: { type: 'string' } }] } })
  answers: Record<string, string | number | string[]>;
}
export class FormResponsePageDto {
  items: FormResponseDto[];
  total: number;
  page: number;
  pageSize: number;
}
