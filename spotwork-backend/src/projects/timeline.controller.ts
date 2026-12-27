import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { SprintListDto } from './sprints.dto.js';
import { SprintsService } from './sprints.service.js';
import { PortfolioTimelineDto, ProjectTimelineDto, TimelineQuery, TrendsDto } from './timeline.dto.js';
import { TimelineService } from './timeline.service.js';
import { PostUpdateDto, ProjectUpdateDto, ProjectUpdatePageDto, WorkloadListDto, WorkloadQuery } from './updates.dto.js';
import { UpdatesService } from './updates.service.js';

/** Registered before ProjectsController, whose `:id` would otherwise catch these paths. */
@ApiTags('Projects')
@Controller('projects')
export class TimelineController {
  constructor(
    private readonly timeline: TimelineService,
    private readonly sprints: SprintsService,
    private readonly updates: UpdatesService,
  ) {}

  /** Open projects the caller can see, with their milestones. */
  @Get('timeline')
  portfolio(@Me() me: Principal, @Query() query: TimelineQuery): Promise<PortfolioTimelineDto> {
    return this.timeline.portfolio(me, query.organisationId);
  }

  /** Sprints running or planned, across projects. */
  @Get('sprints')
  current(@Me() me: Principal, @Query() query: TimelineQuery): Promise<SprintListDto> {
    return this.sprints.current(me, query.organisationId);
  }

  /** How open work is shared among the people of the projects the caller can see. */
  @Get('workload')
  workload(@Me() me: Principal, @Query() query: WorkloadQuery): Promise<WorkloadListDto> {
    return this.updates.workload(me, query);
  }

  @Get(':projectId/updates')
  listUpdates(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Query() query: PageQuery): Promise<ProjectUpdatePageDto> {
    return this.updates.list(me, projectId, query);
  }

  /** Says how the project stands, and tells its people. For managers. */
  @Post(':projectId/updates')
  postUpdate(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: PostUpdateDto): Promise<ProjectUpdateDto> {
    return this.updates.post(me, projectId, dto);
  }

  /** Tasks created, finished and open, week by week, in projects that are not archived. */
  @Get('trends') @RequirePermission('project.read')
  trends(@Me() me: Principal, @Query() query: TimelineQuery): Promise<TrendsDto> {
    return this.timeline.trends(me, query.organisationId);
  }

  @Get(':projectId/timeline')
  project(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string): Promise<ProjectTimelineDto> {
    return this.timeline.project(me, projectId);
  }
}
