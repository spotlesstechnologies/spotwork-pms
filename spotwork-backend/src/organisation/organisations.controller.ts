import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { CreateOrganisationDto, OrganisationDto, UpdateOrganisationDto } from './organisation.dto.js';
import { OrganisationsService } from './organisations.service.js';

@ApiTags('Organisations')
@Controller('organisations')
export class OrganisationsController {
  constructor(private readonly organisations: OrganisationsService) {}

  /** Parents come before their children. */
  @Get() @RequirePermission('organisation.read')
  list(@Me() me: Principal): Promise<OrganisationDto[]> {
    return this.organisations.list(me);
  }

  @Post() @RequirePermission('organisation.manage')
  create(@Me() me: Principal, @Body() dto: CreateOrganisationDto): Promise<OrganisationDto> {
    return this.organisations.create(me, dto);
  }

  @Patch(':id') @RequirePermission('organisation.manage')
  update(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrganisationDto,
  ): Promise<OrganisationDto> {
    return this.organisations.update(me, id, dto);
  }
}
