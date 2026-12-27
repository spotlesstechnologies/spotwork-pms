import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { DepartmentsService } from './departments.service.js';
import { CreateDepartmentDto, DepartmentDto, DepartmentQuery, UpdateDepartmentDto } from './organisation.dto.js';

@ApiTags('Departments')
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get() @RequirePermission('department.read')
  list(@Me() me: Principal, @Query() query: DepartmentQuery): Promise<DepartmentDto[]> {
    return this.departments.list(me, query);
  }

  @Post() @RequirePermission('department.manage')
  create(@Me() me: Principal, @Body() dto: CreateDepartmentDto): Promise<DepartmentDto> {
    return this.departments.create(me, dto);
  }

  @Patch(':id') @RequirePermission('department.manage')
  update(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ): Promise<DepartmentDto> {
    return this.departments.update(me, id, dto);
  }
}
