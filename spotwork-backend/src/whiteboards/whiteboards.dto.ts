import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { ITEM_COLOURS, ITEM_KINDS, type ItemColour, type ItemKind } from './board-items.js';

export class BoardItemDto {
  @ApiProperty({ enum: ITEM_KINDS, enumName: 'BoardItemKind' })
  kind: ItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  @ApiProperty({ enum: ITEM_COLOURS, enumName: 'BoardItemColour' })
  colour: ItemColour;
  text: string;
  /** For a LINE: the ids of the things it joins. */
  @ApiProperty({ type: String, nullable: true, required: false })
  from?: string | null;
  @ApiProperty({ type: String, nullable: true, required: false })
  to?: string | null;
  arrow?: boolean;
  /** For a DRAWING: x and y in turn, from its corner. */
  points?: number[];
}

export const BOARD_VIEWS = ['mine', 'shared', 'bin'] as const;
export class WhiteboardQuery extends PageQuery {
  /** SHARED are those of others that the caller can open. */
  @IsOptional() @IsIn(BOARD_VIEWS)
  view: (typeof BOARD_VIEWS)[number] = 'mine';

  @IsOptional() @IsUUID()
  projectId?: string;
}
export class WhiteboardSummaryDto {
  id: string;
  title: string;
  owner: PersonRefDto | null;
  /** Null when only the owner and those they chose can open it. */
  placeName: string | null;
  sharedWith: number;
  updatedAt: Date;
}
export class WhiteboardPageDto {
  items: WhiteboardSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}
export class WhiteboardShareDto {
  person: PersonRefDto;
  canEdit: boolean;
}
export class PlacedItemDto {
  id: string;
  /** Null when it was taken away. */
  @ApiProperty({ type: () => BoardItemDto, nullable: true })
  item: BoardItemDto | null;
}
export class WhiteboardDto extends WhiteboardSummaryDto {
  /** Goes up with each change. Ask for what came after it. */
  seq: number;
  items: PlacedItemDto[];
  projectId: string | null;
  organisationId: string | null;
  departmentId: string | null;
  /** The people of its place may change it, not only look. */
  openToChange: boolean;
  shares: WhiteboardShareDto[];
  inBin: boolean;
  isOwner: boolean;
  canEdit: boolean;
}
export class CreateWhiteboardDto {
  @Trim() @IsString() @Length(1, 160)
  title: string;

  @IsOptional() @IsString() @MaxLength(40)
  template?: string;

  @NullableOptional() @IsUUID()
  projectId?: string | null;
}
export class UpdateWhiteboardDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 160)
  title?: string;

  /** The place whose people can open it. All null for nobody else. Give the three together. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @NullableOptional() @IsUUID()
  organisationId?: string | null;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  @OptionalNotNull() @IsBoolean()
  openToChange?: boolean;
}
export class WhiteboardShareInputDto {
  @IsUUID()
  personId: string;

  @IsBoolean()
  canEdit: boolean;
}
export class ShareWhiteboardDto {
  /** Everyone it is shared with from now on. */
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => WhiteboardShareInputDto)
  people: WhiteboardShareInputDto[];
}

export class ItemChangeDto {
  /** Chosen by whoever adds it. */
  @IsUUID()
  id: string;

  /** Null to take it away. */
  @ApiProperty({ type: () => BoardItemDto, nullable: true })
  @NullableOptional() @IsObject()
  item: BoardItemDto | null;
}
export class ChangeWhiteboardDto {
  /** What the caller has seen so far. */
  @IsInt() @Min(0)
  since: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ItemChangeDto)
  changes: ItemChangeDto[];
}
export class SinceQuery {
  @Type(() => Number) @IsInt() @Min(0)
  since: number;
}
export class WhiteboardChangesDto {
  seq: number;
  /** Everything that changed after `since`, as it is now. */
  items: PlacedItemDto[];
}
export class JoinWhiteboardDto {
  /** The id of the caller's live connection. */
  @IsString() @Matches(/^[\w-]{10,64}$/)
  connection: string;
}

export class WhiteboardCommentDto {
  id: string;
  /** What it is about. Null for the whole board. */
  itemId: string | null;
  body: string;
  author: PersonRefDto | null;
  createdAt: Date;
  resolved: boolean;
  canDelete: boolean;
}
export class WhiteboardCommentListDto {
  items: WhiteboardCommentDto[];
  total: number;
}
export class AddWhiteboardCommentDto {
  @Trim() @IsString() @Length(1, 2000)
  body: string;

  @NullableOptional() @IsUUID()
  itemId?: string | null;
}
export class ResolveCommentDto {
  @IsBoolean()
  resolved: boolean;
}

export class BoardTemplateDto {
  key: string;
  name: string;
  about: string;
}
export class BoardTemplateListDto {
  items: BoardTemplateDto[];
  total: number;
}
