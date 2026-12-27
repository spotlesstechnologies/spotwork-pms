import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { CreateTeamDto, TeamDto, TeamQuery, UpdateTeamDto } from './organisation.dto.js';
import { TeamsService } from './teams.service.js';

@ApiTags('Teams')
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get() @RequirePermission('team.read')
  list(@Me() me: Principal, @Query() query: TeamQuery): Promise<TeamDto[]> {
    return this.teams.list(me, query);
  }

  @Post() @RequirePermission('team.manage')
  create(@Me() me: Principal, @Body() dto: CreateTeamDto): Promise<TeamDto> {
    return this.teams.create(me, dto);
  }

  @Patch(':id') @RequirePermission('team.manage')
  update(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamDto,
  ): Promise<TeamDto> {
    return this.teams.update(me, id, dto);
  }
}
