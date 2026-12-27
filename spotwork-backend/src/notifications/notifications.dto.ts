import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsOptional, IsString, IsUrl, IsUUID, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { NotificationTopic } from '../generated/prisma/client.js';

export class NotificationDto {
  id: string;
  @ApiProperty({ enum: NotificationTopic, enumName: 'NotificationTopic' })
  topic: NotificationTopic;
  title: string;
  detail: string;
  /** A path in the workspace. */
  link: string;
  createdAt: Date;
  read: boolean;
}

export class NotificationPageDto {
  /** Newest first. */
  items: NotificationDto[];
  total: number;
  unread: number;
  page: number;
  pageSize: number;
}

export class NotificationQuery extends PageQuery {
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  unread?: boolean;
}

export class MarkNotificationsDto {
  /** Leave out for all of them. */
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID(undefined, { each: true })
  ids?: string[];

  /** Only those about this page. */
  @IsOptional() @IsString() @MaxLength(300)
  link?: string;
}

export class NotificationChoiceDto {
  @ApiProperty({ enum: NotificationTopic, enumName: 'NotificationTopic' })
  topic: NotificationTopic;
  inApp: boolean;
  email: boolean;
  push: boolean;
  /** Those that cannot be changed for this topic. */
  @ApiProperty({ enum: ['inApp', 'email', 'push'], isArray: true })
  locked: ('inApp' | 'email' | 'push')[];
}

export class NotificationChoicesDto {
  items: NotificationChoiceDto[];
  /** For browser notifications. Null when this installation does not send them. */
  pushKey: string | null;
}

export class SetNotificationChoiceDto {
  @ApiProperty({ enum: NotificationTopic, enumName: 'NotificationTopic' })
  @IsEnum(NotificationTopic)
  topic: NotificationTopic;

  @IsBoolean()
  inApp: boolean;

  @IsBoolean()
  email: boolean;

  @IsBoolean()
  push: boolean;
}

/** What a browser gives when it agrees to show notifications. */
export class PushDeviceDto {
  @IsString() @MaxLength(1000) @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false })
  endpoint: string;

  @IsString() @MaxLength(200) @Matches(/^[\w-]+$/)
  p256dh: string;

  @IsString() @MaxLength(100) @Matches(/^[\w-]+$/)
  auth: string;
}

export class RemovePushDeviceDto {
  @IsString() @MaxLength(1000)
  endpoint: string;
}
