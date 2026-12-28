import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsTimeZone,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { EmploymentType, UserStatus, WorkMode } from '../generated/prisma/client.js';
import { MembershipDto, NormaliseEmail, OrganisationRefDto, RefDto } from '../identity/auth.dto.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class EmployeeQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  teamId?: string;

  /** Only matches people whose account status the caller may see. */
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus', required: false })
  @IsOptional() @IsEnum(UserStatus)
  status?: UserStatus;
}

export class OrgChartQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class ChartPersonDto extends PersonRefDto {
  /** Not always among the people shown. */
  managerId: string | null;
  organisation: OrganisationRefDto;
  department: string | null;
}

export class OrgChartDto {
  items: ChartPersonDto[];
}

export class PlaceDto {
  @IsUUID()
  organisationId: string;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  @NullableOptional() @IsUUID()
  teamId?: string | null;
}

export class CreateEmployeeDto extends PlaceDto {
  @NormaliseEmail() @IsEmail() @MaxLength(254)
  email: string;

  @Trim() @IsString() @Length(1, 80)
  firstName: string;

  @Trim() @IsString() @Length(1, 80)
  lastName: string;

  @Trim() @IsString() @Length(2, 120)
  jobTitle: string;

  @ApiProperty({ enum: EmploymentType, enumName: 'EmploymentType', required: false })
  @IsOptional() @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode', required: false })
  @IsOptional() @IsEnum(WorkMode)
  workMode?: WorkMode;

  @IsOptional() @IsDateString({ strict: true })
  startDate?: string;

  @IsOptional() @IsUUID()
  managerId?: string;

  @IsUUID()
  roleId: string;

  /** How much of the chosen place the role covers. Defaults to the whole organisation. */
  @ApiProperty({ enum: ['ORGANISATION', 'DEPARTMENT', 'TEAM'], required: false })
  @IsOptional() @IsIn(['ORGANISATION', 'DEPARTMENT', 'TEAM'])
  roleScope?: 'ORGANISATION' | 'DEPARTMENT' | 'TEAM';
}

export class UpdateOwnProfileDto {
  /** International format, for example +2348012345678. */
  @NullableOptional() @IsPhoneNumber() @MaxLength(32)
  phone?: string | null;

  @OptionalNotNull() @IsTimeZone()
  timezone?: string;
}

export class UpdateEmployeeDto extends UpdateOwnProfileDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 80)
  firstName?: string;

  @OptionalNotNull() @Trim() @IsString() @Length(1, 80)
  lastName?: string;

  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  jobTitle?: string;

  @ApiProperty({ enum: EmploymentType, enumName: 'EmploymentType', required: false })
  @OptionalNotNull() @IsEnum(EmploymentType)
  employmentType?: EmploymentType;

  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode', required: false })
  @OptionalNotNull() @IsEnum(WorkMode)
  workMode?: WorkMode;

  @NullableOptional() @IsDateString({ strict: true })
  startDate?: string | null;

  @NullableOptional() @IsUUID()
  managerId?: string | null;
}

export class SetStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'] })
  @IsIn(['ACTIVE', 'SUSPENDED', 'DEACTIVATED'])
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

  /** Kept in the audit log. */
  @Trim() @IsString() @Length(3, 300)
  reason: string;
}

export class AddMembershipDto extends PlaceDto {
  @IsOptional() @IsBoolean()
  isPrimary?: boolean;
}

export class GrantRoleDto extends PlaceDto {
  @IsUUID()
  roleId: string;

  /** Organisation-level grants only: also apply to every child organisation. */
  @IsOptional() @IsBoolean()
  includeDescendants?: boolean;

  @IsOptional() @IsDateString()
  expiresAt?: string;
}

export class EmployeeSummaryDto extends PersonRefDto {
  email: string;
  staffNumber: string;
  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode' })
  workMode: WorkMode;
  /** Only the places the caller may see. */
  memberships: MembershipDto[];
  /** Null when the caller may not see account status. */
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus', nullable: true })
  status: UserStatus | null;
}

export class RoleGrantDto {
  id: string;
  role: RefDto;
  organisation: OrganisationRefDto;
  department: RefDto | null;
  team: RefDto | null;
  includeDescendants: boolean;
  expiresAt: Date | null;
  createdAt: Date;
}

export class EmployeeDetailsDto {
  phone: string | null;
  @ApiProperty({ enum: EmploymentType, enumName: 'EmploymentType' })
  employmentType: EmploymentType;
  startDate: Date | null;
  timezone: string;
  lastLoginAt: Date | null;
  createdAt: Date;
  roles: RoleGrantDto[];
}

export class EmployeeActionsDto {
  manage: boolean;
  assignRoles: boolean;
  revokeSessions: boolean;
  /** Make a link to pass on, with which they choose a new password. */
  resetPassword: boolean;
}

export class EmployeeDto extends EmployeeSummaryDto {
  manager: PersonRefDto | null;
  directReports: PersonRefDto[];
  /** Null unless the caller holds employee.read_details here, or it is their own record. */
  details: EmployeeDetailsDto | null;
  /** What the caller may do to this person. */
  actions: EmployeeActionsDto;
}

export class EmployeePageDto {
  items: EmployeeSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class InvitedEmployeeDto {
  employee: EmployeeDto;
  /** False when the invitation email could not be sent; use resend. */
  invitationSent: boolean;
}

/** An invitation or a password reset for someone who cannot be reached by email. Whoever has the link can set the password, so it is given to that person only. */
export class HandedLinkDto {
  /** Works once, and replaces every link given before. */
  url: string;
}
