import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { PortfolioTimelineDto, ProjectTimelineDto, TimelineQuery, TrendsDto } from './timeline.dto.js';
import { TimelineService } from './timeline.service.js';

/** Registered before ProjectsController, whose `:id` would otherwise catch these paths. */
@ApiTags('Projects')
@Controller('projects')
export class TimelineController {
  constructor(private readonly timeline: TimelineService) {}

  /** Open projects the caller can see, with their milestones. */
  @Get('timeline')
  portfolio(@Me() me: Principal, @Query() query: TimelineQuery): Promise<PortfolioTimelineDto> {
    return this.timeline.portfolio(me, query.organisationId);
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
