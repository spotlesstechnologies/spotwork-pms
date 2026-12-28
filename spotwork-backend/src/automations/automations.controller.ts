import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CursorQuery } from '../common/pagination.dto.js';
import { AutomationDto, AutomationListDto, AutomationQuery, AutomationRunPageDto, CreateAutomationDto, UpdateAutomationDto } from './automations.dto.js';
import { AutomationsService } from './automations.service.js';

/** No @RequirePermission: open to the people of a project, and changed by its managers. The service decides. */
@ApiTags('Automations')
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: AutomationQuery): Promise<AutomationListDto> {
    return this.automations.list(me, query);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateAutomationDto): Promise<AutomationDto> {
    return this.automations.create(me, dto);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAutomationDto): Promise<AutomationDto> {
    return this.automations.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.automations.remove(me, id);
  }

  @Get(':id/runs')
  runs(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() query: CursorQuery): Promise<AutomationRunPageDto> {
    return this.automations.runs(me, id, query);
  }

  @Post('runs/:runId/again') @HttpCode(204)
  again(@Me() me: Principal, @Param('runId', ParseUUIDPipe) runId: string): Promise<void> {
    return this.automations.again(me, runId);
  }
}
