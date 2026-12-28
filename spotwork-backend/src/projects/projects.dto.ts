import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { PageQuery } from '../common/pagination.dto.js';
import { PersonRefDto } from '../common/person.dto.js';
import { LabelColour, ProjectHealth, ProjectRole, ProjectStatus, StatusCategory } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class ProjectQuery extends PageQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Only this department's projects, and those with a task given to someone who works in it. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  /** OPEN is planning, active or on hold. Archived projects appear only under ARCHIVED. */
  @ApiProperty({ enum: ['OPEN', 'CLOSED', 'ARCHIVED'], required: false })
  @IsOptional() @IsIn(['OPEN', 'CLOSED', 'ARCHIVED'])
  state?: 'OPEN' | 'CLOSED' | 'ARCHIVED';

  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth', required: false })
  @IsOptional() @IsEnum(ProjectHealth)
  health?: ProjectHealth;

  /** Only projects the caller takes part in, leaving out those a role lets them see. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  mine?: boolean;

  /** Only the caller's favourites. */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  favourite?: boolean;
}

export class SetFavouriteDto {
  @IsBoolean()
  favourite: boolean;
}

export class ProjectOrganisationDto {
  id: string;
  name: string;
  colour: string;
}

export class ProjectSummaryDto {
  id: string;
  key: string;
  name: string;
  /** Start of its description. */
  about: string;
  organisation: ProjectOrganisationDto;
  departmentName: string | null;
  owner: PersonRefDto | null;
  @ApiProperty({ enum: ProjectStatus, enumName: 'ProjectStatus' })
  status: ProjectStatus;
  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth' })
  health: ProjectHealth;
  startDate: Date | null;
  dueDate: Date | null;
  archived: boolean;
  openTasks: number;
  doneTasks: number;
  overdueTasks: number;
}

export class ProjectPageDto {
  items: ProjectSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class ProjectMemberDto extends PersonRefDto {
  @ApiProperty({ enum: ProjectRole, enumName: 'ProjectRole' })
  role: ProjectRole;
}

export class WorkflowStatusDto {
  id: string;
  name: string;
  @ApiProperty({ enum: StatusCategory, enumName: 'StatusCategory' })
  category: StatusCategory;
  /** Statuses a task may move to from here. */
  nextIds: string[];
  /** Tasks in it now, finished ones included. */
  taskCount: number;
}

export class LabelDto {
  id: string;
  name: string;
  @ApiProperty({ enum: LabelColour, enumName: 'LabelColour' })
  colour: LabelColour;
}

export const SPRINT_STATES = ['PLANNED', 'ACTIVE', 'COMPLETED'] as const;
export type SprintState = (typeof SPRINT_STATES)[number];

export class SprintRefDto {
  id: string;
  name: string;
  @ApiProperty({ enum: SPRINT_STATES, enumName: 'SprintState' })
  state: SprintState;
}

export class MilestoneDto {
  id: string;
  name: string;
  description: string;
  dueDate: Date;
  completedAt: Date | null;
  overdue: boolean;
  openTasks: number;
  doneTasks: number;
  overdueTasks: number;
}

export class EpicDto {
  id: string;
  name: string;
  description: string;
  completedAt: Date | null;
  /** Main tasks. */
  openTasks: number;
  doneTasks: number;
  overdueTasks: number;
}

export class ReleaseDto {
  id: string;
  name: string;
  notes: string;
  targetDate: Date | null;
  releasedAt: Date | null;
  overdue: boolean;
  /** Main tasks. */
  openTasks: number;
  doneTasks: number;
  overdueTasks: number;
}

export class ProjectDto extends ProjectSummaryDto {
  description: string;
  members: ProjectMemberDto[];
  /** In board order. */
  statuses: WorkflowStatusDto[];
  workflowVersion: number;
  /** Soonest first. */
  milestones: MilestoneDto[];
  labels: LabelDto[];
  /** Latest first. */
  sprints: SprintRefDto[];
  /** In the order added. */
  epics: EpicDto[];
  /** Those to come, soonest first, then those that are out, latest first. */
  releases: ReleaseDto[];
  /** Its chat channel. Null when there is none, or the caller is not in the project. */
  channelId: string | null;
  canManage: boolean;
  /** The caller may create, change and move tasks. */
  canContribute: boolean;
}

export class CreateProjectDto {
  @IsUUID()
  organisationId: string;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  /** Prefix of task references. Unique across the platform and permanent. */
  @Matches(/^[A-Z][A-Z0-9]{1,9}$/)
  key: string;

  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  description?: string;

  /** Defaults to the caller. */
  @IsOptional() @IsUUID()
  ownerId?: string;

  @NullableOptional() @IsDateString({ strict: true })
  startDate?: string | null;

  @NullableOptional() @IsDateString({ strict: true })
  dueDate?: string | null;

  /** Copies its statuses, labels, epics, milestones and tasks. Its dates count from startDate, or from today. */
  @IsOptional() @IsUUID()
  templateId?: string;
}

export class UpdateProjectDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(5000)
  description?: string;

  /** Must already be a member. Becomes a manager of the project. */
  @OptionalNotNull() @IsUUID()
  ownerId?: string;

  @ApiProperty({ enum: ProjectStatus, enumName: 'ProjectStatus', required: false })
  @OptionalNotNull() @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth', required: false })
  @OptionalNotNull() @IsEnum(ProjectHealth)
  health?: ProjectHealth;

  @NullableOptional() @IsDateString({ strict: true })
  startDate?: string | null;

  @NullableOptional() @IsDateString({ strict: true })
  dueDate?: string | null;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}

export class SetProjectMemberDto {
  @IsUUID()
  userId: string;

  @ApiProperty({ enum: ProjectRole, enumName: 'ProjectRole' })
  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class DeliveryQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class HealthCountDto {
  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth' })
  health: ProjectHealth;
  count: number;
}

export class OrganisationDeliveryDto {
  id: string;
  name: string;
  colour: string;
  openProjects: number;
  openTasks: number;
  overdueTasks: number;
}

/** Each figure equals the total of the project or task list with the matching filter. */
export class DeliverySummaryDto {
  openProjects: number;
  byHealth: HealthCountDto[];
  openTasks: number;
  overdueTasks: number;
  unassignedTasks: number;
  /** Open risks rated high. */
  highRisks: number;
  byOrganisation: OrganisationDeliveryDto[];
}
