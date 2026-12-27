import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsHexColor,
  IsIn,
  IsOptional,
  IsString,
  IsTimeZone,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { OrganisationType } from '../generated/prisma/client.js';

export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));
/** Absent means "leave unchanged"; null means "clear". */
export const NullableOptional = () => ValidateIf((_, value) => value !== undefined && value !== null);
/** Absent is fine but null is not, for columns that cannot be cleared. */
export const OptionalNotNull = () => ValidateIf((_, value) => value !== undefined);

export class OrganisationDto {
  id: string;
  name: string;
  slug: string;
  @ApiProperty({ enum: OrganisationType, enumName: 'OrganisationType' })
  type: OrganisationType;
  parentId: string | null;
  colour: string;
  timezone: string;
  archived: boolean;
  departmentCount: number;
  peopleCount: number;
  canManage: boolean;
  /** The caller may add child organisations here. */
  canAddChild: boolean;
  /** The caller may create departments here. */
  canManageDepartments: boolean;
  /** The caller may create projects that belong to the whole organisation. */
  canCreateProjects: boolean;
}

export class CreateOrganisationDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  /** Lowercase identifier, unique across the platform. */
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(60)
  slug: string;

  @ApiProperty({ enum: ['SUBSIDIARY', 'BRAND'] })
  @IsIn(['SUBSIDIARY', 'BRAND'])
  type: 'SUBSIDIARY' | 'BRAND';

  @IsUUID()
  parentId: string;

  @IsOptional() @IsHexColor() @Length(7, 7)
  colour?: string;

  @IsOptional() @IsTimeZone()
  timezone?: string;
}

export class UpdateOrganisationDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @IsHexColor() @Length(7, 7)
  colour?: string;

  @OptionalNotNull() @IsTimeZone()
  timezone?: string;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}

export class DepartmentQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class DepartmentDto {
  id: string;
  name: string;
  description: string | null;
  organisationId: string;
  organisationName: string;
  head: PersonRefDto | null;
  archived: boolean;
  teamCount: number;
  peopleCount: number;
  canManage: boolean;
  /** The caller may create teams here. */
  canManageTeams: boolean;
  canCreateProjects: boolean;
}

export class CreateDepartmentDto {
  @IsUUID()
  organisationId: string;

  @Trim() @IsString() @Length(2, 120)
  name: string;

  @NullableOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @NullableOptional() @IsUUID()
  headId?: string | null;
}

export class UpdateDepartmentDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @NullableOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @NullableOptional() @IsUUID()
  headId?: string | null;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}

export class TeamQuery extends DepartmentQuery {
  @IsOptional() @IsUUID()
  departmentId?: string;
}

export class TeamDto {
  id: string;
  name: string;
  organisationId: string;
  organisationName: string;
  departmentId: string;
  departmentName: string;
  lead: PersonRefDto | null;
  archived: boolean;
  peopleCount: number;
  canManage: boolean;
}

export class CreateTeamDto {
  @IsUUID()
  departmentId: string;

  @Trim() @IsString() @Length(2, 120)
  name: string;

  @NullableOptional() @IsUUID()
  leadId?: string | null;
}

export class UpdateTeamDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @NullableOptional() @IsUUID()
  leadId?: string | null;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}
