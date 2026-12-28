import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { ShiftSwapState } from '../generated/prisma/client.js';
import { Trim } from '../organisation/organisation.dto.js';
import { SHIFT_WARNINGS, ShiftDto, type ShiftWarning } from './shifts.dto.js';

export class ColleagueShiftsDto {
  person: PersonRefDto;
  /** Published ones that have not begun. */
  shifts: ShiftDto[];
}

export class ShiftColleaguesDto {
  items: ColleagueShiftsDto[];
  total: number;
}

export class AskSwapDto {
  @IsUUID()
  userId: string;

  /** A shift of theirs to take for it. Leave out to give the shift away. */
  @IsOptional() @IsUUID()
  returnShiftId?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}

export class AnswerSwapDto {
  @IsBoolean()
  accept: boolean;
}

export class DecideSwapDto {
  @IsBoolean()
  approve: boolean;

  /** Read by both. */
  @IsOptional() @Trim() @IsString() @MaxLength(300)
  reason?: string;
}

export class ShiftSwapDto {
  id: string;
  @ApiProperty({ enum: ShiftSwapState, enumName: 'ShiftSwapState' })
  state: ShiftSwapState;
  shift: ShiftDto;
  /** What `from` takes for it. Null when the shift is given away. */
  returnShift: ShiftDto | null;
  from: PersonRefDto;
  to: PersonRefDto;
  /** From whoever asked. */
  note: string;
  /** From whoever decided. */
  reason: string;
  createdAt: Date;
}

export class SwapToDecideDto extends ShiftSwapDto {
  /** About `to` taking the shift. */
  @ApiProperty({ enum: SHIFT_WARNINGS, enumName: 'ShiftWarning', isArray: true })
  warnings: ShiftWarning[];
  /** About `from` taking the other one. */
  @ApiProperty({ enum: SHIFT_WARNINGS, enumName: 'ShiftWarning', isArray: true })
  returnWarnings: ShiftWarning[];
}

export class MySwapsDto {
  items: ShiftSwapDto[];
  total: number;
}

export class SwapsToDecideDto {
  items: SwapToDecideDto[];
  total: number;
}
