import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { AutomationState, TaskPriority } from '../generated/prisma/client.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

/** What sets an automation off. Those with a task can look at it and change it. */
export const TRIGGERS = ['task.created', 'task.status', 'task.assignees', 'task.dueSoon', 'task.overdue', 'task.blocked', 'milestone.late', 'request.approved', 'schedule'] as const;
export type AutomationTrigger = (typeof TRIGGERS)[number];
export const CONDITIONS = ['PRIORITY', 'TYPE', 'LABEL', 'ASSIGNED'] as const;
export const ACTIONS = ['ASSIGN', 'STATUS', 'PRIORITY', 'COMMENT', 'NOTIFY', 'CREATE_TASK', 'SUMMARY'] as const;
export type AutomationActionKind = (typeof ACTIONS)[number];
export const AUDIENCES = ['ASSIGNEES', 'CREATOR', 'MANAGERS', 'OWNER', 'PEOPLE'] as const;
export type AutomationAudience = (typeof AUDIENCES)[number];
export const REPEATS = ['WEEKDAYS', 'WEEKLY', 'MONTHLY'] as const;

export class AutomationTriggerDto {
  @ApiProperty({ enum: TRIGGERS, enumName: 'AutomationTrigger' })
  @IsIn(TRIGGERS)
  kind: AutomationTrigger;

  /** For task.status: the status it arrives in. Any when left out. */
  @IsOptional() @IsUUID()
  statusId?: string;

  /** Before the due date, after it, or without a change while blocked. */
  @IsOptional() @IsInt() @Min(1) @Max(30)
  days?: number;

  /** For request.approved: the kind of request. */
  @IsOptional() @IsUUID()
  requestTypeId?: string;

  @ApiProperty({ enum: REPEATS, enumName: 'AutomationRepeat', required: false })
  @IsOptional() @IsIn(REPEATS)
  repeat?: (typeof REPEATS)[number];

  /** For WEEKLY, from 1, Monday, to 7. MONTHLY is always the first of the month. */
  @IsOptional() @IsInt() @Min(1) @Max(7)
  weekday?: number;

  /** Lagos time. */
  @IsOptional() @IsInt() @Min(0) @Max(23)
  hour?: number;
}

export class AutomationConditionDto {
  @ApiProperty({ enum: CONDITIONS, enumName: 'AutomationCondition' })
  @IsIn(CONDITIONS)
  kind: (typeof CONDITIONS)[number];

  /** One of these is enough. For ASSIGNED: yes or no. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsString({ each: true }) @MaxLength(40, { each: true })
  values: string[];
}

export class AutomationActionDto {
  @ApiProperty({ enum: ACTIONS, enumName: 'AutomationAction' })
  @IsIn(ACTIONS)
  kind: AutomationActionKind;

  /** People of the project: to assign, or to tell when `audience` is PEOPLE. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true })
  userIds?: string[];

  /** For ASSIGN: takes the task away from those who had it. */
  @IsOptional() @IsBoolean()
  replace?: boolean;

  @IsOptional() @IsUUID()
  statusId?: string;

  @ApiProperty({ enum: TaskPriority, enumName: 'TaskPriority', required: false })
  @IsOptional() @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiProperty({ enum: AUDIENCES, enumName: 'AutomationAudience', required: false })
  @IsOptional() @IsIn(AUDIENCES)
  audience?: AutomationAudience;

  /** The words of a comment or notification, or the title of a new task. {task}, {project}, {milestone} and {request} are filled in. */
  @IsOptional() @Trim() @IsString() @Length(2, 180)
  text?: string;

  /** Of a new task. */
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(0) @Max(365)
  dueInDays?: number;
}

export class AutomationDto {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  owner: PersonRefDto | null;
  trigger: AutomationTriggerDto;
  conditions: AutomationConditionDto[];
  actions: AutomationActionDto[];
  version: number;
  enabled: boolean;
  failures: number;
  /** Null when it never ran. */
  lastRunAt: Date | null;
  @ApiProperty({ enum: AutomationState, enumName: 'AutomationState', nullable: true })
  lastState: AutomationState | null;
  canEdit: boolean;
}
export class AutomationListDto {
  items: AutomationDto[];
  total: number;
}
export class AutomationQuery {
  /** Of one project, for everyone in it. Left out: of all projects the caller manages. */
  @IsOptional() @IsUUID()
  projectId?: string;
}
export class AutomationSettingsDto {
  @ValidateNested() @Type(() => AutomationTriggerDto)
  trigger: AutomationTriggerDto;

  @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => AutomationConditionDto)
  conditions: AutomationConditionDto[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => AutomationActionDto)
  actions: AutomationActionDto[];
}
export class CreateAutomationDto extends AutomationSettingsDto {
  @IsUUID()
  projectId: string;

  @Trim() @IsString() @Length(2, 80)
  name: string;
}
export class UpdateAutomationDto {
  @IsInt()
  version: number;

  @OptionalNotNull() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @OptionalNotNull() @IsBoolean()
  enabled?: boolean;

  /** All of the settings, or none. */
  @OptionalNotNull() @ValidateNested() @Type(() => AutomationSettingsDto)
  settings?: AutomationSettingsDto;
}
export class AutomationRunDto {
  id: string;
  @ApiProperty({ enum: AutomationState, enumName: 'AutomationState' })
  state: AutomationState;
  /** What it was about, such as EAT-4. Empty for a schedule. */
  about: string;
  steps: string[];
  error: string;
  createdAt: Date;
  doneAt: Date | null;
}
export class AutomationRunPageDto {
  items: AutomationRunDto[];
  nextCursor: string | null;
}
