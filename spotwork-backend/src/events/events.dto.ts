import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDate, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PersonRefDto } from '../common/person.dto.js';
import { EventReply, Frequency } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export const REMINDERS = [0, 5, 10, 15, 30, 60, 1440];

/** An event on one day. One that repeats appears once for each. */
export class EventDto {
  id: string;
  /** The company's date it starts on. */
  day: Date;
  start: Date;
  /** Not included. */
  end: Date;
  allDay: boolean;
  title: string;
  /** A room, an address or a link. */
  place: string;
  repeats: boolean;
  /** Whose calendar it is on. Null for a private event. */
  calendarName: string | null;
  organiser: PersonRefDto | null;
  /** The caller organises it. */
  mine: boolean;
  /** Null when the caller was not invited. */
  @ApiProperty({ enum: EventReply, enumName: 'EventReply', nullable: true })
  reply: EventReply | null;
}

export class EventListDto {
  /** In order of their start. */
  items: EventDto[];
  total: number;
}

export class InvitedDto {
  person: PersonRefDto;
  @ApiProperty({ enum: EventReply, enumName: 'EventReply' })
  reply: EventReply;
}

export class EventTimeDto {
  day: Date;
  start: Date;
  end: Date;
}

export class EventDetailDto extends EventDto {
  description: string;
  @ApiProperty({ enum: Frequency, enumName: 'Frequency', nullable: true })
  frequency: Frequency | null;
  every: number;
  until: Date | null;
  remindMinutes: number | null;
  organisationId: string | null;
  departmentId: string | null;
  /** Empty for someone who sees it only because it is on a company calendar. */
  invited: InvitedDto[];
  cancelled: boolean;
  /** The next five, leaving out days that were cancelled. */
  next: EventTimeDto[];
  canEdit: boolean;
}

export class EventQuery {
  @IsDay()
  from: string;

  /** Included. At most 62 days after `from`. */
  @IsDay()
  to: string;
}

export class CreateEventDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(300)
  place?: string;

  @Type(() => Date) @IsDate()
  start: Date;

  /** After the start. At most 14 days later, or one day when it repeats. */
  @Type(() => Date) @IsDate()
  end: Date;

  /** Both times are then midnights in Lagos. */
  @IsOptional() @IsBoolean()
  allDay?: boolean;

  @ApiProperty({ enum: Frequency, enumName: 'Frequency', required: false, nullable: true })
  @NullableOptional() @IsEnum(Frequency)
  frequency?: Frequency | null;

  /** Every so many days, weeks or months. */
  @IsOptional() @IsInt() @Min(1) @Max(12)
  every?: number;

  @NullableOptional() @IsDay()
  until?: string | null;

  /** How long before it to remind people. Null for no reminder. */
  @NullableOptional() @IsIn(REMINDERS)
  remindMinutes?: number | null;

  /** Colleagues to invite. The organiser is there already. */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  inviteIds?: string[];

  /** Puts it on the calendar of everyone there and in the companies beneath. Needs channel.manage. */
  @NullableOptional() @IsUUID()
  organisationId?: string | null;

  /** Only for the people of this department. */
  @NullableOptional() @IsUUID()
  departmentId?: string | null;
}

/** Applies to every day of an event that repeats. A new time asks everyone to answer again. */
export class UpdateEventDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  description?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(300)
  place?: string;

  @OptionalNotNull() @Type(() => Date) @IsDate()
  start?: Date;

  @OptionalNotNull() @Type(() => Date) @IsDate()
  end?: Date;

  @OptionalNotNull() @IsBoolean()
  allDay?: boolean;

  @ApiProperty({ enum: Frequency, enumName: 'Frequency', required: false, nullable: true })
  @NullableOptional() @IsEnum(Frequency)
  frequency?: Frequency | null;

  @OptionalNotNull() @IsInt() @Min(1) @Max(12)
  every?: number;

  @NullableOptional() @IsDay()
  until?: string | null;

  @NullableOptional() @IsIn(REMINDERS)
  remindMinutes?: number | null;

  /** Everyone who should be invited. */
  @OptionalNotNull() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  inviteIds?: string[];
}

export class CancelEventDto {
  /** One day of an event that repeats. Leave out to cancel all of it. */
  @NullableOptional() @IsDay()
  day?: string | null;
}

export class ReplyDto {
  @ApiProperty({ enum: ['YES', 'NO', 'MAYBE'] })
  @IsIn(['YES', 'NO', 'MAYBE'])
  reply: 'YES' | 'NO' | 'MAYBE';
}

export class AvailabilityQueryDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true })
  userIds: string[];

  @Type(() => Date) @IsDate()
  start: Date;

  /** At most 14 days after the start. */
  @Type(() => Date) @IsDate()
  end: Date;
}

export class BusyDto {
  start: Date;
  end: Date;
}

export class PersonAvailabilityDto {
  userId: string;
  /** When they have something in their calendar, and never what it is. */
  busy: BusyDto[];
}

export class AvailabilityDto {
  items: PersonAvailabilityDto[];
}
