import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CreateRiskDto, RiskDto, RiskPageDto, RiskQuery, UpdateRiskDto } from './risks.dto.js';
import { RisksService } from './risks.service.js';

/** As with projects, the service answers only for projects the caller can see. */
@ApiTags('Risks')
@Controller()
export class RisksController {
  constructor(private readonly risks: RisksService) {}

  /** Open ones first, then the most serious. */
  @Get('risks')
  list(@Me() me: Principal, @Query() query: RiskQuery): Promise<RiskPageDto> {
    return this.risks.list(me, query);
  }

  @Post('projects/:projectId/risks')
  create(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: CreateRiskDto): Promise<RiskDto> {
    return this.risks.create(me, projectId, dto);
  }

  @Patch('projects/:projectId/risks/:id')
  update(
    @Me() me: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRiskDto,
  ): Promise<RiskDto> {
    return this.risks.update(me, projectId, id, dto);
  }

  @Delete('projects/:projectId/risks/:id') @HttpCode(204)
  async remove(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.risks.remove(me, projectId, id);
  }
}
