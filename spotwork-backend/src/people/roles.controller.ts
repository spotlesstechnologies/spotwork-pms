import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { CreateRoleDto, PermissionDto, RoleDto, UpdateRoleDto } from './roles.dto.js';
import { RolesService } from './roles.service.js';

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get() @RequirePermission('role.read')
  list(@Me() me: Principal): Promise<RoleDto[]> {
    return this.roles.list(me);
  }

  @Get('permissions') @RequirePermission('role.read')
  permissions(): PermissionDto[] {
    return this.roles.permissions();
  }

  @Post() @RequirePermission('role.manage')
  create(@Me() me: Principal, @Body() dto: CreateRoleDto): Promise<RoleDto> {
    return this.roles.create(me, dto);
  }

  @Patch(':id') @RequirePermission('role.manage')
  update(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ): Promise<RoleDto> {
    return this.roles.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204) @RequirePermission('role.manage')
  async remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.roles.remove(me, id);
  }
}
