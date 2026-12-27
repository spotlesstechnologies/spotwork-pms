import { IsOptional, IsUUID } from 'class-validator';
import { ProjectSummaryDto } from './projects.dto.js';
import { TaskCardDto } from './tasks.dto.js';

export class TimelineQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class TimelineTaskDto extends TaskCardDto {
  startDate: Date | null;
  /** Ids of tasks that must be finished first. Some may not be on the timeline. */
  blockedByIds: string[];
}

export class TimelineMilestoneDto {
  id: string;
  name: string;
  dueDate: Date;
  completed: boolean;
  overdue: boolean;
}

export class TimelineSprintDto {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
}

export class ProjectTimelineDto {
  /** Open tasks, dated or not, and dated ones finished in the last 90 days. Never cancelled ones. */
  tasks: TimelineTaskDto[];
  milestones: TimelineMilestoneDto[];
  sprints: TimelineSprintDto[];
  /** There were more tasks than one timeline shows. */
  truncated: boolean;
}

export class TimelineProjectDto extends ProjectSummaryDto {
  milestones: TimelineMilestoneDto[];
}

export class PortfolioTimelineDto {
  /** Open projects, soonest to start first. */
  items: TimelineProjectDto[];
  /** All of them, though at most 200 are listed. */
  total: number;
}

export class TrendWeekDto {
  /** A Monday. */
  start: Date;
  /** The Sunday after. In the last week, today. */
  end: Date;
  created: number;
  /** Completed, not cancelled. */
  finished: number;
  /** Still open when the week ended. */
  open: number;
}

export class TrendsDto {
  /** Twelve weeks, the last of which is not over yet. */
  weeks: TrendWeekDto[];
}
