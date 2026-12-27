import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { ProjectHealth } from '../generated/prisma/client.js';
import { Trim } from '../organisation/organisation.dto.js';

export class PostUpdateDto {
  /** Becomes the health of the project. */
  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth' })
  @IsEnum(ProjectHealth)
  health: ProjectHealth;

  @Trim() @IsString() @Length(1, 5000)
  body: string;
}

export class ProjectUpdateDto {
  id: string;
  author: PersonRefDto | null;
  @ApiProperty({ enum: ProjectHealth, enumName: 'ProjectHealth' })
  health: ProjectHealth;
  body: string;
  createdAt: Date;
}

export class ProjectUpdatePageDto {
  /** Newest first. */
  items: ProjectUpdateDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class WorkloadQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;

  @IsOptional() @IsUUID()
  projectId?: string;
}

export class WorkloadDto {
  person: PersonRefDto;
  openTasks: number;
  overdueTasks: number;
  /** Due today or in the six days after. */
  dueThisWeek: number;
  /** Estimated hours of open tasks. A shared task is divided equally. */
  hours: number;
  /** Open tasks without an estimate, which `hours` cannot count. */
  withoutEstimate: number;
  projects: number;
}

export class WorkloadListDto {
  /** Most work first, people without open tasks included. */
  items: WorkloadDto[];
  total: number;
}
