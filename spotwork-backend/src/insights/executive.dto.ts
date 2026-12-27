import { ApiProperty } from '@nestjs/swagger';
import { EmploymentType, UserStatus, WorkMode } from '../generated/prisma/client.js';

export class StatusCountDto {
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status: UserStatus;
  count: number;
}

export class EmploymentCountDto {
  @ApiProperty({ enum: EmploymentType, enumName: 'EmploymentType' })
  type: EmploymentType;
  count: number;
}

export class WorkModeCountDto {
  @ApiProperty({ enum: WorkMode, enumName: 'WorkMode' })
  mode: WorkMode;
  count: number;
}

export class OrganisationHeadcountDto {
  id: string;
  name: string;
  colour: string;
  people: number;
  departments: number;
}

export class DepartmentHeadcountDto {
  id: string;
  name: string;
  organisationName: string;
  people: number;
  hasHead: boolean;
}

export class ExecutiveOverviewDto {
  /** Everyone except deactivated accounts, each counted once. */
  people: number;
  byStatus: StatusCountDto[];
  byEmployment: EmploymentCountDto[];
  byWorkMode: WorkModeCountDto[];
  byOrganisation: OrganisationHeadcountDto[];
  byDepartment: DepartmentHeadcountDto[];
  joinedLast30Days: number;
  withoutManager: number;
  withoutDepartment: number;
}
