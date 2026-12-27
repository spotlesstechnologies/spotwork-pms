import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { type PersonRefDto, personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';

export class FileDto {
  id: string;
  name: string;
  /** In bytes. */
  size: number;
  /** Found from its contents. Only images, voice notes and PDFs are told apart. */
  mime: string;
  /** The length of a voice note. Null for any other file. */
  seconds: number | null;
  /** Checked for viruses. False only where no scanner is set up. */
  scanned: boolean;
  uploadedBy: PersonRefDto | null;
  createdAt: Date;
}

export class DocumentDto extends FileDto {
  /** The task, conversation or report it was added to. */
  place: string;
  /** Its page in the workspace. */
  link: string;
}

export class DocumentPageDto {
  /** Newest first. */
  items: DocumentDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class DocumentQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Only files on its tasks and in its channel. */
  @IsOptional() @IsUUID()
  projectId?: string;
}

export class FileLimitsDto {
  maxBytes: number;
}

export class UploadQuery {
  @IsString() @Length(1, 300)
  name: string;

  /** Makes it a voice note. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(600)
  seconds?: number;
}

export class AddFilesDto {
  /** Files the caller has uploaded and not used yet. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds: string[];
}

export const fileInclude = { uploadedBy: personRefSelect } satisfies Prisma.StoredFileInclude;
export const filesInclude = { include: fileInclude, orderBy: { id: 'asc' } } satisfies Prisma.StoredFileFindManyArgs;
export const toFile = (f: Prisma.StoredFileGetPayload<{ include: typeof fileInclude }>): FileDto => ({
  id: f.id,
  name: f.name,
  size: f.size,
  mime: f.mime,
  seconds: f.seconds,
  scanned: f.scannedAt !== null,
  uploadedBy: toPersonRef(f.uploadedBy),
  createdAt: f.createdAt,
});
