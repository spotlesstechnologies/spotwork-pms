import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { WikiKind, WikiState } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class WikiSpaceDto {
  id: string;
  name: string;
  about: string;
  /** The company, department or project it belongs to, whose people can read it. */
  placeName: string;
  organisationId: string;
  departmentId: string | null;
  projectId: string | null;
  /** A page is published only by someone who looks after the space. */
  reviewed: boolean;
  archived: boolean;
  /** Published pages. */
  pages: number;
  /** Write pages. */
  canWrite: boolean;
  /** Change the space, choose its writers and publish. */
  canManage: boolean;
}
export class WikiSpacePageDto {
  items: WikiSpaceDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class WikiSpaceQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;
}

export class WikiTreeItemDto {
  id: string;
  title: string;
  /** Null at the top. For readers, the nearest page above that they can open. */
  parentId: string | null;
  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind' })
  kind: WikiKind;
  @ApiProperty({ enum: WikiState, enumName: 'WikiState' })
  state: WikiState;
  published: boolean;
}
export class WikiSpaceDetailDto extends WikiSpaceDto {
  /** Besides those who look after it. */
  writers: PersonRefDto[];
  /** In the order to show them, each after its parent. */
  tree: WikiTreeItemDto[];
  /** Put aside, for writers only. */
  bin: WikiTreeItemDto[];
}

export class CreateWikiSpaceDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  about?: string;

  @IsOptional() @IsUUID()
  organisationId?: string;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  /** Instead of an organisation or department. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @IsOptional() @IsBoolean()
  reviewed?: boolean;
}
export class UpdateWikiSpaceDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  about?: string;

  @OptionalNotNull() @IsBoolean()
  reviewed?: boolean;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;

  @OptionalNotNull() @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true })
  writerIds?: string[];
}

export class PageTemplateDto {
  key: string;
  name: string;
  about: string;
}
export class PageTemplateListDto {
  items: PageTemplateDto[];
  total: number;
}

export class WikiCrumbDto {
  id: string;
  title: string;
}
export class WikiPageDto {
  id: string;
  spaceId: string;
  spaceName: string;
  title: string;
  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind' })
  kind: WikiKind;
  /** For readers always PUBLISHED. */
  @ApiProperty({ enum: WikiState, enumName: 'WikiState' })
  state: WikiState;
  /** The draft for whoever asked for it, otherwise what was last published. */
  @ApiProperty({ type: 'object', additionalProperties: true })
  content: object;
  /** Of the draft. Send it back with a change. */
  version: number;
  /** Null while nothing has been published. */
  publishedAt: Date | null;
  publishedBy: PersonRefDto | null;
  /** The draft says something else than what was published. */
  hasChanges: boolean;
  updatedAt: Date;
  updatedBy: PersonRefDto | null;
  /** The pages above it that the caller can open, the topmost first. */
  above: WikiCrumbDto[];
  files: FileDto[];
  /** What was said when it was sent back. For writers. */
  reviewNote: string;
  archived: boolean;
  canWrite: boolean;
  canPublish: boolean;
}

export class WikiPageQuery {
  /** What is being written, for writers. */
  @ApiProperty({ enum: ['true', 'false'], required: false })
  @IsOptional() @IsString()
  draft?: string;
}
export class CreateWikiPageDto {
  @Trim() @IsString() @Length(1, 200)
  title: string;

  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind', required: false })
  @IsOptional() @IsEnum(WikiKind)
  kind?: WikiKind;

  @NullableOptional() @IsUUID()
  parentId?: string | null;

  @IsOptional() @IsString() @MaxLength(40)
  template?: string;
}
export class SaveWikiPageDto {
  /** The version these changes began from. */
  @IsInt() @Min(1)
  version: number;

  @OptionalNotNull() @Trim() @IsString() @Length(1, 200)
  title?: string;

  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind', required: false })
  @OptionalNotNull() @IsEnum(WikiKind)
  kind?: WikiKind;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @OptionalNotNull() @IsObject()
  content?: object;
}
export class MoveWikiPageDto {
  /** Null for the top. */
  @NullableOptional() @IsUUID()
  parentId?: string | null;

  /** Before this page, or at the end. */
  @NullableOptional() @IsUUID()
  beforeId?: string | null;
}
export class PublishWikiPageDto {
  @IsInt() @Min(1)
  version: number;

  /** What changed. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
export class DeclineWikiPageDto {
  @Trim() @IsString() @Length(2, 1000)
  note: string;
}

export class WikiVersionDto {
  number: number;
  title: string;
  note: string;
  publishedAt: Date;
  publishedBy: PersonRefDto | null;
}
export class WikiVersionListDto {
  /** Latest first, at most 100. */
  items: WikiVersionDto[];
  total: number;
}
export class WikiVersionDetailDto extends WikiVersionDto {
  @ApiProperty({ type: 'object', additionalProperties: true })
  content: object;
}

export class WikiCommentDto {
  id: string;
  body: string;
  author: PersonRefDto | null;
  createdAt: Date;
  canDelete: boolean;
}
export class WikiCommentPageDto {
  items: WikiCommentDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class AddWikiCommentDto {
  @Trim() @IsString() @Length(1, 5000)
  body: string;
}

export class WikiSearchQuery extends PageQuery {
  @IsOptional() @IsUUID()
  spaceId?: string;

  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind', required: false })
  @IsOptional() @IsEnum(WikiKind)
  kind?: WikiKind;
}
export class WikiHitDto {
  id: string;
  title: string;
  @ApiProperty({ enum: WikiKind, enumName: 'WikiKind' })
  kind: WikiKind;
  spaceId: string;
  spaceName: string;
  excerpt: string;
  publishedAt: Date;
}
export class WikiHitPageDto {
  items: WikiHitDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class WikiWaitingDto {
  /** Drafts waiting for the caller to publish or send back. */
  items: WikiHitDto[];
  total: number;
}
