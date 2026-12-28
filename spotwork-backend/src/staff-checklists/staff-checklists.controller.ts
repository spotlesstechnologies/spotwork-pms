import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { HandoverService } from './handover.service.js';
import {
  AddStaffStepDto,
  HandoverDto,
  HandOverDto,
  HandoverResultDto,
  MyStaffStepsDto,
  SaveStaffTemplateDto,
  StaffChecklistDto,
  StaffChecklistPageDto,
  StaffChecklistQuery,
  StaffTemplateDto,
  StaffTemplateQuery,
  StartStaffChecklistDto,
  UpdateStaffChecklistDto,
  UpdateStaffStepDto,
} from './staff-checklists.dto.js';
import { StaffChecklistsService } from './staff-checklists.service.js';

/**
 * No @RequirePermission where someone given a step, or the line manager of a
 * person who leaves, may hold no role. The service decides for each one.
 */
@ApiTags('Joining and leaving')
@Controller('staff-checklists')
export class StaffChecklistsController {
  constructor(
    private readonly checklists: StaffChecklistsService,
    private readonly handover: HandoverService,
  ) {}

  @Get() @RequirePermission('employee.manage')
  list(@Me() me: Principal, @Query() query: StaffChecklistQuery): Promise<StaffChecklistPageDto> {
    return this.checklists.list(me, query);
  }

  @Get('mine')
  mine(@Me() me: Principal): Promise<MyStaffStepsDto> {
    return this.checklists.mine(me);
  }

  @Get('template') @RequirePermission('employee.manage')
  template(@Me() me: Principal, @Query() query: StaffTemplateQuery): Promise<StaffTemplateDto> {
    return this.checklists.getTemplate(me, query);
  }

  @Post('template') @HttpCode(200) @RequirePermission('employee.manage')
  saveTemplate(@Me() me: Principal, @Body() dto: SaveStaffTemplateDto): Promise<StaffTemplateDto> {
    return this.checklists.saveTemplate(me, dto);
  }

  @Post() @RequirePermission('employee.manage')
  start(@Me() me: Principal, @Body() dto: StartStaffChecklistDto): Promise<StaffChecklistDto> {
    return this.checklists.start(me, dto);
  }

  @Patch('steps/:stepId') @HttpCode(204)
  updateStep(@Me() me: Principal, @Param('stepId', ParseUUIDPipe) stepId: string, @Body() dto: UpdateStaffStepDto): Promise<void> {
    return this.checklists.updateStep(me, stepId, dto);
  }

  @Delete('steps/:stepId') @HttpCode(204) @RequirePermission('employee.manage')
  removeStep(@Me() me: Principal, @Param('stepId', ParseUUIDPipe) stepId: string): Promise<void> {
    return this.checklists.removeStep(me, stepId);
  }

  @Get(':id') @RequirePermission('employee.manage')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<StaffChecklistDto> {
    return this.checklists.get(me, id);
  }

  @Patch(':id') @RequirePermission('employee.manage')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffChecklistDto): Promise<StaffChecklistDto> {
    return this.checklists.update(me, id, dto);
  }

  @Post(':id/steps') @RequirePermission('employee.manage')
  addStep(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddStaffStepDto): Promise<StaffChecklistDto> {
    return this.checklists.addStep(me, id, dto);
  }

  @Get(':id/handover')
  leftBehind(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<HandoverDto> {
    return this.handover.get(me, id);
  }

  @Post(':id/handover') @HttpCode(200)
  handOver(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HandOverDto): Promise<HandoverResultDto> {
    return this.handover.pass(me, id, dto);
  }
}
