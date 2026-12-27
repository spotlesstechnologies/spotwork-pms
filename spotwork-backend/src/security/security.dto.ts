import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CursorQuery } from '../common/pagination.dto.js';
import { ClientApp } from '../generated/prisma/client.js';

export class LoginAttemptQuery extends CursorQuery {
  @IsOptional() @Transform(({ value }: { value: unknown }) => value === 'true' || value === true) @IsBoolean()
  failedOnly?: boolean;
}

export class AuditQuery extends CursorQuery {
  /** Matches the start of the action, for example "role.". */
  @IsOptional() @IsString() @MaxLength(80)
  action?: string;

  @IsOptional() @IsUUID()
  actorId?: string;

  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsString() @MaxLength(64)
  resourceId?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

export class SecuritySummaryDto {
  activeSessions: number;
  failedSignIns24h: number;
  lockedAccounts: number;
  activeAccounts: number;
  accountsWithMfa: number;
}

export class LoginAttemptDto {
  id: string;
  email: string;
  @ApiProperty({ enum: ClientApp, enumName: 'ClientApp' })
  client: ClientApp;
  succeeded: boolean;
  reason: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export class LoginAttemptPageDto {
  items: LoginAttemptDto[];
  nextCursor: string | null;
}

export class ActiveSessionDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  @ApiProperty({ enum: ClientApp, enumName: 'ClientApp' })
  client: ClientApp;
  mfaVerified: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  rotatedAt: Date;
  current: boolean;
}

export class ActiveSessionPageDto {
  items: ActiveSessionDto[];
  nextCursor: string | null;
}

export class AuditEntryDto {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  organisationName: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true })
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: Date;
}

export class AuditPageDto {
  items: AuditEntryDto[];
  nextCursor: string | null;
}
