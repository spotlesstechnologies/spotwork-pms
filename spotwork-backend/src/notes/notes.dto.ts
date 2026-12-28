import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsDate, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { NoteKind } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class NotebookDto {
  id: string;
  name: string;
  notes: number;
}
export class NotebookListDto {
  items: NotebookDto[];
  total: number;
}
export class SaveNotebookDto {
  @Trim() @IsString() @Length(1, 80)
  name: string;
}

export const NOTE_VIEWS = ['mine', 'shared', 'bin'] as const;
export class NoteQuery extends PageQuery {
  /** SHARED are those of others that they let the caller read. */
  @IsOptional() @IsIn(NOTE_VIEWS)
  view: (typeof NOTE_VIEWS)[number] = 'mine';

  @ApiProperty({ enum: NoteKind, enumName: 'NoteKind', required: false })
  @IsOptional() @IsEnum(NoteKind)
  kind?: NoteKind;

  @IsOptional() @IsUUID()
  notebookId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;

  @IsOptional() @IsUUID()
  eventId?: string;
}

export class NoteLinkDto {
  id: string;
  name: string;
}
export class NoteSummaryDto {
  id: string;
  title: string;
  @ApiProperty({ enum: NoteKind, enumName: 'NoteKind' })
  kind: NoteKind;
  excerpt: string;
  pinned: boolean;
  owner: PersonRefDto | null;
  notebookId: string | null;
  remindAt: Date | null;
  /** With how many others it is shared. */
  sharedWith: number;
  updatedAt: Date;
}
export class NotePageDto {
  items: NoteSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class NoteShareDto {
  person: PersonRefDto;
  canEdit: boolean;
}
export class NoteDto extends NoteSummaryDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  content: object;
  /** Send it back with a change. */
  version: number;
  /** Null when there is none, or the caller cannot open it. */
  project: NoteLinkDto | null;
  event: NoteLinkDto | null;
  shares: NoteShareDto[];
  inBin: boolean;
  isOwner: boolean;
  canEdit: boolean;
}

export class CreateNoteDto {
  @IsOptional() @Trim() @IsString() @MaxLength(200)
  title?: string;

  @ApiProperty({ enum: NoteKind, enumName: 'NoteKind', required: false })
  @IsOptional() @IsEnum(NoteKind)
  kind?: NoteKind;

  /** Plain words, for a quick note. */
  @IsOptional() @IsString() @MaxLength(10_000)
  text?: string;

  @NullableOptional() @IsUUID()
  notebookId?: string | null;

  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @NullableOptional() @IsUUID()
  eventId?: string | null;
}
export class SaveNoteDto {
  /** The version these changes began from. Needed with a title or content. */
  @IsOptional() @IsInt() @Min(1)
  version?: number;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @OptionalNotNull() @IsObject()
  content?: object;

  // The rest is for the owner alone.

  @ApiProperty({ enum: NoteKind, enumName: 'NoteKind', required: false })
  @OptionalNotNull() @IsEnum(NoteKind)
  kind?: NoteKind;

  @OptionalNotNull() @IsBoolean()
  pinned?: boolean;

  @NullableOptional() @IsUUID()
  notebookId?: string | null;

  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @NullableOptional() @IsUUID()
  eventId?: string | null;

  /** When to remind the owner. */
  @NullableOptional() @Type(() => Date) @IsDate()
  remindAt?: Date | null;
}
export class NoteShareInputDto {
  @IsUUID()
  personId: string;

  @IsBoolean()
  canEdit: boolean;
}
export class ShareNoteDto {
  /** Everyone it is shared with from now on. */
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => NoteShareInputDto)
  people: NoteShareInputDto[];
}

export class BookmarkDto {
  id: string;
  title: string;
  url: string;
}
export class BookmarkListDto {
  items: BookmarkDto[];
  total: number;
}
export class CreateBookmarkDto {
  @Trim() @IsString() @Length(1, 200)
  title: string;

  /** A web address, or a path in the workspace that begins with a slash. */
  @Trim() @IsString() @Length(1, 2000)
  url: string;
}
