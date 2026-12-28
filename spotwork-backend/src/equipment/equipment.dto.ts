import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { EquipmentKind } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

const kind = () => ApiProperty({ enum: EquipmentKind, enumName: 'EquipmentKind' });
export const EQUIPMENT_STATES = ['FREE', 'GIVEN', 'RETIRED'] as const;
export type EquipmentState = (typeof EQUIPMENT_STATES)[number];
const state = () => ApiProperty({ enum: EQUIPMENT_STATES, enumName: 'EquipmentState' });

export class EquipmentQuery extends PageQuery {
  @IsOptional() @IsIn(EQUIPMENT_STATES)
  state?: EquipmentState;

  @IsOptional() @IsUUID()
  organisationId?: string;

  /** What this person has now. */
  @IsOptional() @IsUUID()
  userId?: string;
}

export class EquipmentLoanDto {
  id: string;
  person: PersonRefDto | null;
  givenOn: Date;
  givenBy: PersonRefDto | null;
  givenNote: string;
  /** When the person said that they have it. */
  confirmedAt: Date | null;
  returnedOn: Date | null;
  returnedTo: PersonRefDto | null;
  returnNote: string;
}

export class EquipmentSummaryDto {
  id: string;
  /** The number on its label. */
  tag: string;
  name: string;
  @kind()
  kind: EquipmentKind;
  serial: string;
  organisation: EquipmentPlaceDto;
  @state()
  state: EquipmentState;
  /** Who has it now. */
  loan: EquipmentLoanDto | null;
}

export class EquipmentPlaceDto {
  id: string;
  name: string;
  colour: string;
}

export class EquipmentPageDto {
  items: EquipmentSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class EquipmentDto extends EquipmentSummaryDto {
  note: string;
  boughtOn: Date | null;
  retiredAt: Date | null;
  retiredReason: string;
  /** The newest first. */
  history: EquipmentLoanDto[];
}

export class MyEquipmentItemDto {
  loanId: string;
  tag: string;
  name: string;
  @kind()
  kind: EquipmentKind;
  serial: string;
  givenOn: Date;
  givenNote: string;
  confirmedAt: Date | null;
}

export class MyEquipmentDto {
  items: MyEquipmentItemDto[];
  total: number;
}

export class CreateEquipmentDto {
  @IsUUID()
  organisationId: string;

  @Trim() @IsString() @Length(1, 40)
  tag: string;

  @Trim() @IsString() @Length(2, 120)
  name: string;

  @kind() @IsEnum(EquipmentKind)
  kind: EquipmentKind;

  @IsOptional() @Trim() @IsString() @MaxLength(80)
  serial?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  note?: string;

  @NullableOptional() @IsDay()
  boughtOn?: string | null;
}

export class UpdateEquipmentDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 40)
  tag?: string;

  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @ApiProperty({ enum: EquipmentKind, enumName: 'EquipmentKind', required: false }) @OptionalNotNull() @IsEnum(EquipmentKind)
  kind?: EquipmentKind;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(80)
  serial?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(500)
  note?: string;

  @NullableOptional() @IsDay()
  boughtOn?: string | null;
}

export class RetireEquipmentDto {
  @IsBoolean()
  retired: boolean;

  /** Such as sold, broken or lost. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  reason?: string;
}

export class GiveEquipmentDto {
  @IsUUID()
  userId: string;

  /** Its condition, and what goes with it. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}

export class ReturnEquipmentDto {
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
