import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { RiskRating, RiskState } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { TaskProjectDto } from './tasks.dto.js';

export class RiskQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Without this, archived projects are left out. */
  @IsOptional() @IsUUID()
  projectId?: string;

  @ApiProperty({ enum: RiskState, enumName: 'RiskState', required: false })
  @IsOptional() @IsEnum(RiskState)
  state?: RiskState;

  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating', required: false })
  @IsOptional() @IsEnum(RiskRating)
  level?: RiskRating;
}

export class RiskDto {
  id: string;
  project: TaskProjectDto;
  title: string;
  /** What it would do to the project. */
  effect: string;
  /** What is being done about it. */
  response: string;
  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating' })
  likelihood: RiskRating;
  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating' })
  impact: RiskRating;
  /** Likelihood and impact taken together. */
  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating' })
  level: RiskRating;
  /** HAPPENED came true; CLOSED can no longer happen. */
  @ApiProperty({ enum: RiskState, enumName: 'RiskState' })
  state: RiskState;
  owner: PersonRefDto | null;
  raisedBy: PersonRefDto | null;
  reviewDate: Date | null;
  /** Open, and its review date has passed. */
  reviewOverdue: boolean;
  createdAt: Date;
  closedAt: Date | null;
}

export class RiskPageDto {
  items: RiskDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class CreateRiskDto {
  @Trim() @IsString() @Length(2, 200)
  title: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  effect?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  response?: string;

  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating' })
  @IsEnum(RiskRating)
  likelihood: RiskRating;

  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating' })
  @IsEnum(RiskRating)
  impact: RiskRating;

  /** A manager or member of the project. */
  @NullableOptional() @IsUUID()
  ownerId?: string | null;

  @NullableOptional() @IsDay()
  reviewDate?: string | null;
}

export class UpdateRiskDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  title?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  effect?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  response?: string;

  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating', required: false })
  @OptionalNotNull() @IsEnum(RiskRating)
  likelihood?: RiskRating;

  @ApiProperty({ enum: RiskRating, enumName: 'RiskRating', required: false })
  @OptionalNotNull() @IsEnum(RiskRating)
  impact?: RiskRating;

  @ApiProperty({ enum: RiskState, enumName: 'RiskState', required: false })
  @OptionalNotNull() @IsEnum(RiskState)
  state?: RiskState;

  /** A manager or member of the project. */
  @NullableOptional() @IsUUID()
  ownerId?: string | null;

  @NullableOptional() @IsDay()
  reviewDate?: string | null;
}
