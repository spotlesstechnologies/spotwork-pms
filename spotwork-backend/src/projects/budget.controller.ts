import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { BudgetDto, CostPageDto, CreateCostDto, SetBudgetDto, UpdateCostDto } from './budget.dto.js';
import { BudgetService } from './budget.service.js';

/** For the project's managers only, reading included. */
@ApiTags('Budgets')
@Controller('projects/:projectId/budget')
export class BudgetController {
  constructor(private readonly budgets: BudgetService) {}

  @Get()
  get(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string): Promise<BudgetDto> {
    return this.budgets.get(me, projectId);
  }

  @Post() @HttpCode(200)
  async set(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: SetBudgetDto): Promise<BudgetDto> {
    await this.budgets.set(me, projectId, dto);
    return this.budgets.get(me, projectId);
  }

  /** Latest first. */
  @Get('costs')
  costs(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Query() query: PageQuery): Promise<CostPageDto> {
    return this.budgets.costs(me, projectId, query);
  }

  @Post('costs')
  async addCost(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: CreateCostDto): Promise<BudgetDto> {
    await this.budgets.addCost(me, projectId, dto);
    return this.budgets.get(me, projectId);
  }

  @Patch('costs/:id')
  async updateCost(
    @Me() me: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCostDto,
  ): Promise<BudgetDto> {
    await this.budgets.updateCost(me, projectId, id, dto);
    return this.budgets.get(me, projectId);
  }

  @Delete('costs/:id') @HttpCode(204)
  async removeCost(@Me() me: Principal, @Param('projectId', ParseUUIDPipe) projectId: string, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.budgets.removeCost(me, projectId, id);
  }
}
