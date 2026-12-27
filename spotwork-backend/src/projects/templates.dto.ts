import { IsBoolean, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { Trim } from '../organisation/organisation.dto.js';
import { ProjectOrganisationDto } from './projects.dto.js';

export class ProjectTemplateDto {
  id: string;
  name: string;
  description: string;
  organisation: ProjectOrganisationDto;
  createdBy: PersonRefDto | null;
  createdAt: Date;
  taskCount: number;
  milestoneCount: number;
  canDelete: boolean;
}

export class SaveTemplateDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  description?: string;

  /** Off keeps the statuses, labels, epics and milestones only. */
  @IsBoolean()
  includeTasks: boolean;
}
