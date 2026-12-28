import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PersonRefDto } from '../common/person.dto.js';
import { CallOutcome, CallState } from '../generated/prisma/client.js';

/** What a browser may send at once: a description of its sound and pictures, or ways to reach it. */
export const MAX_SIGNAL = 30_000;

export class CallDto {
  id: string;
  /** The direct conversation it belongs to. */
  channelId: string;
  /** Began with cameras. Either person can turn theirs on or off later. */
  video: boolean;
  @ApiProperty({ enum: CallState, enumName: 'CallState' })
  state: CallState;
  @ApiProperty({ enum: CallOutcome, enumName: 'CallOutcome', nullable: true })
  outcome: CallOutcome | null;
  /** The other person. */
  person: PersonRefDto;
  /** The caller began it. */
  mine: boolean;
  /** The caller's own window that takes part, among all they may have open. */
  seat: string | null;
  startedAt: Date;
  answeredAt: Date | null;
}
export class CallListDto {
  items: CallDto[];
  total: number;
}

export class IceServerDto {
  urls: string[];
  username?: string;
  credential?: string;
}
export class CallSetupDto {
  /** Helpers for browsers that cannot reach each other directly. None are needed within one network. */
  iceServers: IceServerDto[];
  ringSeconds: number;
}

export class SeatDto {
  /** Chosen at random by the browser window that takes part. */
  @IsUUID()
  seat: string;
}
export class StartCallDto extends SeatDto {
  @IsUUID()
  channelId: string;

  @IsBoolean()
  video: boolean;
}
export class SendSignalDto extends SeatDto {
  @IsString() @Length(1, MAX_SIGNAL)
  data: string;
}
export class SignalQuery extends SeatDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(2_147_483_647)
  after: number = 0;
}
export class SignalDto {
  id: number;
  data: string;
}
export class SignalListDto {
  items: SignalDto[];
  total: number;
}
