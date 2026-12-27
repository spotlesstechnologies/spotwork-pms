import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Min, ValidateNested } from 'class-validator';
import { StatusCategory } from '../generated/prisma/client.js';
import { Trim } from '../organisation/organisation.dto.js';

const MAX_STATUSES = 20;

export class WorkflowStepDto {
  /** The id of an existing status, or any name of your own for a new one. */
  @IsString() @Length(1, 36)
  key: string;

  @Trim() @IsString() @Length(1, 40)
  name: string;

  @ApiProperty({ enum: StatusCategory, enumName: 'StatusCategory' })
  @IsEnum(StatusCategory)
  category: StatusCategory;

  /** Keys of the statuses a task may move to from here. */
  @IsArray() @ArrayMaxSize(MAX_STATUSES) @ArrayUnique() @IsString({ each: true })
  next: string[];
}

/** Where the tasks of a deleted status go. */
export class StatusReplacementDto {
  @IsUUID()
  from: string;

  @IsString() @Length(1, 36)
  to: string;
}

export class SaveWorkflowDto {
  /** The `workflowVersion` these changes were made to. */
  @IsInt() @Min(1)
  version: number;

  /** Every status, in board order. One left out is deleted. */
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(MAX_STATUSES) @ValidateNested({ each: true }) @Type(() => WorkflowStepDto)
  statuses: WorkflowStepDto[];

  /** Needed for each deleted status that still has tasks. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_STATUSES) @ValidateNested({ each: true }) @Type(() => StatusReplacementDto)
  replacements?: StatusReplacementDto[];
}
