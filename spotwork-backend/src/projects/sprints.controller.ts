import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { BacklogDto, CompleteSprintDto, CreateSprintDto, SprintReportDto, UpdateSprintDto } from './sprints.dto.js';
import { SprintsService } from './sprints.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** Read by anyone who can see the project; changed by its managers. The service checks both. */
@ApiTags('Projects')
@Controller('projects/:projectId')
export class SprintsController {
  constructor(private readonly sprints: SprintsService) {}

  /** Sprints, and the tasks to plan. */
  @Get('backlog')
  backlog(@Me() me: Principal, @Id('projectId') projectId: string): Promise<BacklogDto> {
    return this.sprints.backlog(me, projectId);
  }

  /** One sprint, with how it stood each day. */
  @Get('sprints/:id')
  get(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<SprintReportDto> {
    return this.sprints.get(me, projectId, id);
  }

  @Post('sprints')
  async create(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateSprintDto): Promise<BacklogDto> {
    await this.sprints.create(me, projectId, dto);
    return this.sprints.backlog(me, projectId);
  }

  @Patch('sprints/:id')
  async update(
    @Me() me: Principal,
    @Id('projectId') projectId: string,
    @Id() id: string,
    @Body() dto: UpdateSprintDto,
  ): Promise<BacklogDto> {
    await this.sprints.update(me, projectId, id, dto);
    return this.sprints.backlog(me, projectId);
  }

  /** Only before it starts. Its tasks return to the backlog. */
  @Delete('sprints/:id') @HttpCode(204)
  async remove(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.sprints.remove(me, projectId, id);
  }

  /** Runs from today. One sprint runs at a time in a project. */
  @Post('sprints/:id/start') @HttpCode(200)
  async start(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<BacklogDto> {
    await this.sprints.start(me, projectId, id);
    return this.sprints.backlog(me, projectId);
  }

  /** Cannot be undone. Finished tasks stay with the sprint. */
  @Post('sprints/:id/complete') @HttpCode(200)
  async complete(
    @Me() me: Principal,
    @Id('projectId') projectId: string,
    @Id() id: string,
    @Body() dto: CompleteSprintDto,
  ): Promise<BacklogDto> {
    await this.sprints.complete(me, projectId, id, dto.moveToSprintId);
    return this.sprints.backlog(me, projectId);
  }
}
