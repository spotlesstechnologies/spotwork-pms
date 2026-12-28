import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { DeliveryState } from '../generated/prisma/client.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

/** What a webhook may tell of. Several kinds of history can stand behind one of them. */
export const WEBHOOK_EVENTS = {
  'task.created': 'A task is created',
  'task.status': 'A task changes status',
  'task.assignees': 'A task is given to someone else',
  'task.dueDate': 'The due date of a task changes',
  'project.update': 'An update is written about a project',
} as const;
export type WebhookEvent = keyof typeof WEBHOOK_EVENTS;
export const WEBHOOK_EVENT_KEYS = Object.keys(WEBHOOK_EVENTS) as WebhookEvent[];

export class WebhookDto {
  id: string;
  name: string;
  url: string;
  organisationId: string;
  organisationName: string;
  projectId: string | null;
  projectName: string | null;
  @ApiProperty({ enum: WEBHOOK_EVENT_KEYS, enumName: 'WebhookEvent', isArray: true })
  events: WebhookEvent[];
  enabled: boolean;
  /** Given up in a row. At ten it is switched off. */
  failures: number;
  /** Null until something was sent. */
  lastDeliveredAt: Date | null;
}
export class WebhookListDto {
  items: WebhookDto[];
  total: number;
}
export class WebhookSecretDto {
  secret: string;
}
export class CreateWebhookDto {
  @Trim() @IsString() @Length(1, 80)
  name: string;

  /** Must begin with https:// and be on the public internet. */
  @Trim() @IsString() @MaxLength(1000)
  url: string;

  @IsUUID()
  organisationId: string;

  /** Only what happens in this project. */
  @IsOptional() @IsUUID()
  projectId?: string;

  @ApiProperty({ enum: WEBHOOK_EVENT_KEYS, enumName: 'WebhookEvent', isArray: true })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsIn(WEBHOOK_EVENT_KEYS, { each: true })
  events: WebhookEvent[];
}
export class UpdateWebhookDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 80)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(1000)
  url?: string;

  @ApiProperty({ enum: WEBHOOK_EVENT_KEYS, enumName: 'WebhookEvent', isArray: true, required: false })
  @OptionalNotNull() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsIn(WEBHOOK_EVENT_KEYS, { each: true })
  events?: WebhookEvent[];

  @OptionalNotNull() @IsBoolean()
  enabled?: boolean;
}
export class WebhookDeliveryDto {
  id: string;
  event: string;
  @ApiProperty({ enum: DeliveryState, enumName: 'DeliveryState' })
  state: DeliveryState;
  tries: number;
  status: number | null;
  error: string;
  createdAt: Date;
  /** When it is tried again. Null when it is not. */
  nextAt: Date | null;
}
export class WebhookDeliveryPageDto {
  items: WebhookDeliveryDto[];
  nextCursor: string | null;
}
