import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PersonRefDto } from '../common/person.dto.js';
import { CallOutcome, CallPlace, CallState } from '../generated/prisma/client.js';

/** What a browser may send at once: a description of its sound and pictures, or ways to reach it. */
export const MAX_SIGNAL = 30_000;

export class CallPersonDto extends PersonRefDto {
  /** The window they take part with. */
  seat: string;
}
export class CallDto {
  id: string;
  /** The conversation it belongs to. */
  channelId: string;
  /** The other person, or the group. */
  name: string;
  /** More than two may take part. */
  group: boolean;
  /** Began with cameras. Everyone can turn their own on or off later. */
  video: boolean;
  @ApiProperty({ enum: CallState, enumName: 'CallState' })
  state: CallState;
  /** How it ended for all, seen from the caller. */
  @ApiProperty({ enum: CallOutcome, enumName: 'CallOutcome', nullable: true })
  outcome: CallOutcome | null;
  /** The other person, or whoever began a group call. */
  person: PersonRefDto;
  /** Everyone else who is in it now. */
  people: CallPersonDto[];
  /** How many others it still rings for. */
  ringing: number;
  /** The caller began it. */
  mine: boolean;
  /** The caller's own part in it. Null when they joined the group after it began. */
  @ApiProperty({ enum: CallPlace, enumName: 'CallPlace', nullable: true })
  place: CallPlace | null;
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
  /** At once in a group call. Each browser sends its sound and picture to every other. */
  mostPeople: number;
}

export class SeatDto {
  /** Chosen at random by the browser window that takes part. A new one each time. */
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
  /** The seat of the person it is meant for. */
  @IsUUID()
  to: string;

  @IsString() @Length(1, MAX_SIGNAL)
  data: string;
}
export class SignalQuery extends SeatDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(2_147_483_647)
  after: number = 0;
}
export class SignalDto {
  id: number;
  /** The seat it came from. */
  from: string;
  data: string;
}
export class SignalListDto {
  items: SignalDto[];
  total: number;
}
