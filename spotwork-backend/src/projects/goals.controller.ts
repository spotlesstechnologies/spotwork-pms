import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CreateEpicDto, CreateReleaseDto, PublishReleaseDto, UpdateEpicDto, UpdateReleaseDto } from './goals.dto.js';
import { GoalsService } from './goals.service.js';
import { ProjectDto } from './projects.dto.js';
import { ProjectsService } from './projects.service.js';
import { CreateRecurringTaskDto, RecurringTaskListDto, UpdateRecurringTaskDto } from './recurring.dto.js';
import { RecurringService } from './recurring.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** For project managers. The services answer only for projects the caller can see. */
@ApiTags('Projects')
@Controller('projects/:projectId')
export class GoalsController {
  constructor(
    private readonly goals: GoalsService,
    private readonly projects: ProjectsService,
  ) {}

  @Post('epics')
  async createEpic(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateEpicDto): Promise<ProjectDto> {
    await this.goals.createEpic(me, projectId, dto);
    return this.projects.get(me, projectId);
  }

  @Patch('epics/:id')
  async updateEpic(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string, @Body() dto: UpdateEpicDto): Promise<ProjectDto> {
    await this.goals.updateEpic(me, projectId, id, dto);
    return this.projects.get(me, projectId);
  }

  @Delete('epics/:id') @HttpCode(204)
  async deleteEpic(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.goals.deleteEpic(me, projectId, id);
  }

  @Post('releases')
  async createRelease(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateReleaseDto): Promise<ProjectDto> {
    await this.goals.createRelease(me, projectId, dto);
    return this.projects.get(me, projectId);
  }

  @Patch('releases/:id')
  async updateRelease(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string, @Body() dto: UpdateReleaseDto): Promise<ProjectDto> {
    await this.goals.updateRelease(me, projectId, id, dto);
    return this.projects.get(me, projectId);
  }

  /** Marks it as out. Cannot be undone. */
  @Post('releases/:id/publish') @HttpCode(200)
  async publish(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string, @Body() dto: PublishReleaseDto): Promise<ProjectDto> {
    await this.goals.publish(me, projectId, id, dto.moveToReleaseId);
    return this.projects.get(me, projectId);
  }

  @Delete('releases/:id') @HttpCode(204)
  async deleteRelease(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.goals.deleteRelease(me, projectId, id);
  }
}

@ApiTags('Projects')
@Controller('projects/:projectId/recurring-tasks')
export class RecurringController {
  constructor(private readonly recurring: RecurringService) {}

  /** Everyone in the project can see what repeats. */
  @Get()
  list(@Me() me: Principal, @Id('projectId') projectId: string): Promise<RecurringTaskListDto> {
    return this.recurring.list(me, projectId);
  }

  @Post()
  async create(@Me() me: Principal, @Id('projectId') projectId: string, @Body() dto: CreateRecurringTaskDto): Promise<RecurringTaskListDto> {
    await this.recurring.create(me, projectId, dto);
    return this.recurring.list(me, projectId);
  }

  @Patch(':id')
  async update(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string, @Body() dto: UpdateRecurringTaskDto): Promise<RecurringTaskListDto> {
    await this.recurring.update(me, projectId, id, dto);
    return this.recurring.list(me, projectId);
  }

  @Delete(':id') @HttpCode(204)
  async remove(@Me() me: Principal, @Id('projectId') projectId: string, @Id() id: string): Promise<void> {
    await this.recurring.remove(me, projectId, id);
  }
}
