import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PersonRefDto } from '../common/person.dto.js';
import { CodeHost, CodeKind } from '../generated/prisma/client.js';
import { Trim } from '../organisation/organisation.dto.js';

export class ApiKeyDto {
  id: string;
  name: string;
  /** Its first letters. The rest is shown once, when it is made. */
  start: string;
  readOnly: boolean;
  owner: PersonRefDto | null;
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
}
export class ApiKeyListDto {
  items: ApiKeyDto[];
  total: number;
}
export class NewApiKeyDto extends ApiKeyDto {
  /** Shown this once. */
  key: string;
}
export const KEY_DAYS = [30, 90, 365] as const;
export class CreateApiKeyDto {
  @Trim() @IsString() @Length(1, 80)
  name: string;

  @IsBoolean()
  readOnly: boolean;

  @ApiProperty({ enum: KEY_DAYS })
  @IsIn(KEY_DAYS)
  days: number;
}
export class ApiKeyQuery {
  /** Those of everyone the caller looks after. Needs integration.manage. */
  @IsOptional() @IsIn(['mine', 'all'])
  view: 'mine' | 'all' = 'mine';
}

export class CalendarFeedDto {
  /** Null when there is none. */
  createdAt: Date | null;
  lastUsedAt: Date | null;
}
export class CalendarFeedCountDto {
  people: number;
  /** Read by another calendar at least once. */
  used: number;
}
export class NewCalendarFeedDto {
  /** Shown this once, without the server in front of it. Whoever has it can read the calendar. */
  address: string;
}

export class CodeConnectionDto {
  id: string;
  projectId: string;
  projectName: string;
  @ApiProperty({ enum: CodeHost, enumName: 'CodeHost' })
  host: CodeHost;
  /** Null until its first genuine message, and until then it is not connected. */
  repository: string | null;
  connectedAt: Date | null;
  lastAt: Date | null;
  /** To be entered at GitHub or GitLab, with the server in front of it. */
  address: string;
}
export class CodeConnectionListDto {
  items: CodeConnectionDto[];
  total: number;
}
export class CodeSecretDto {
  secret: string;
}
export class RenewSecretDto {
  /** Makes a new one, and the one before stops working. */
  @IsBoolean()
  renew: boolean;
}
export class RepositoryQuery {
  @IsUUID()
  projectId: string;
}
export class CreateCodeConnectionDto {
  @IsUUID()
  projectId: string;

  @ApiProperty({ enum: CodeHost, enumName: 'CodeHost' })
  @IsEnum(CodeHost)
  host: CodeHost;
}
export class CodeLinkDto {
  id: string;
  @ApiProperty({ enum: CodeKind, enumName: 'CodeKind' })
  kind: CodeKind;
  ref: string;
  title: string;
  url: string;
  author: string;
  /** open, merged or closed. Empty for a commit. */
  state: string;
  repository: string;
  at: Date;
}
export class CodeLinkListDto {
  items: CodeLinkDto[];
  total: number;
}
