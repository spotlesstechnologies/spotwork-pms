import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { PLACE_KINDS, type PlaceKind } from './library-access.js';

export class LibraryPlaceDto {
  @ApiProperty({ enum: PLACE_KINDS, enumName: 'LibraryPlaceKind' })
  kind: PlaceKind;
  /** Of the company, department or project. For private files, of the caller. */
  id: string;
  name: string;
  /** Add documents, folders and versions, and put them in order. */
  canWrite: boolean;
  /** Also delete what others added. */
  canManage: boolean;
}
export class LibraryPlaceRefDto {
  @ApiProperty({ enum: PLACE_KINDS, enumName: 'LibraryPlaceKind' })
  kind: PlaceKind;
  id: string;
  name: string;
  /** Documents there, outside the bin. */
  documents: number;
}
export class LibraryPlaceListDto {
  /** Private files first, then companies, departments and projects. */
  items: LibraryPlaceRefDto[];
  total: number;
}

export class LibraryPlaceQuery extends PageQuery {
  @ApiProperty({ enum: PLACE_KINDS, enumName: 'LibraryPlaceKind' })
  @IsIn(PLACE_KINDS)
  kind: PlaceKind;

  /** Not needed for private files. */
  @IsOptional() @IsUUID()
  placeId?: string;
}
export class LibraryContentsQuery extends LibraryPlaceQuery {
  /** Left out, the top of the place. Ignored in a search, which covers the whole place. */
  @IsOptional() @IsUUID()
  folderId?: string;
}

export class FolderRefDto {
  id: string;
  name: string;
}
export class FolderDto extends FolderRefDto {
  /** Documents and folders directly in it. */
  holds: number;
}
export class LibraryDocumentDto {
  id: string;
  name: string;
  /** The number of the current version. */
  version: number;
  file: FileDto;
  folder: FolderRefDto | null;
  /** When the current version was added. */
  updatedAt: Date;
  /** Null outside the bin. */
  deletedAt: Date | null;
  /** Put it in the bin, or bring it back. */
  canDelete: boolean;
}
export class LibraryContentsDto {
  place: LibraryPlaceDto;
  /** From the top down to the folder itself. */
  path: FolderRefDto[];
  folders: FolderDto[];
  /** Documents, by name. */
  items: LibraryDocumentDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class LibraryBinDto {
  /** Newest first. */
  items: LibraryDocumentDto[];
  total: number;
}
/** Every folder of a place, to move something. */
export class FolderChoiceDto extends FolderRefDto {
  parentId: string | null;
  /** 0 at the top. */
  depth: number;
}
export class FolderListDto {
  /** Each after the folder it is in. */
  items: FolderChoiceDto[];
  total: number;
}

export class LibraryVersionDto {
  number: number;
  file: FileDto;
  note: string;
  /** The earlier version that this one brought back. */
  restores: number | null;
  by: PersonRefDto | null;
  createdAt: Date;
}
export class LibraryDocumentDetailDto extends LibraryDocumentDto {
  place: LibraryPlaceDto;
  path: FolderRefDto[];
  createdBy: PersonRefDto | null;
  createdAt: Date;
  /** Newest first. */
  versions: LibraryVersionDto[];
}

export class CreateFolderDto {
  @ApiProperty({ enum: PLACE_KINDS, enumName: 'LibraryPlaceKind' })
  @IsIn(PLACE_KINDS)
  kind: PlaceKind;

  @IsOptional() @IsUUID()
  placeId?: string;

  @IsOptional() @IsUUID()
  parentId?: string;

  @Trim() @IsString() @Length(1, 120)
  name: string;
}
export class UpdateFolderDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 120)
  name?: string;

  /** Null moves it to the top. */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @NullableOptional() @IsUUID()
  parentId?: string | null;
}
export class AddDocumentsDto {
  @ApiProperty({ enum: PLACE_KINDS, enumName: 'LibraryPlaceKind' })
  @IsIn(PLACE_KINDS)
  kind: PlaceKind;

  @IsOptional() @IsUUID()
  placeId?: string;

  @IsOptional() @IsUUID()
  folderId?: string;

  /** Files the caller has uploaded and not used yet. Each becomes a document. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds: string[];
}
export class UpdateDocumentDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 200)
  name?: string;

  /** Null moves it to the top. */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @NullableOptional() @IsUUID()
  folderId?: string | null;
}
export class AddVersionDto {
  /** A file the caller has uploaded and not used yet. */
  @IsUUID()
  fileId: string;

  /** What changed. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
export class AddedDocumentsDto {
  ids: string[];
}
