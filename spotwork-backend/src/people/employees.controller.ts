import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import {
  AddMembershipDto,
  CreateEmployeeDto,
  EmployeeDto,
  EmployeePageDto,
  EmployeeQuery,
  GrantRoleDto,
  HandedLinkDto,
  InvitedEmployeeDto,
  OrgChartDto,
  OrgChartQuery,
  SetStatusDto,
  UpdateEmployeeDto,
  UpdateOwnProfileDto,
} from './employees.dto.js';
import { EmployeesService } from './employees.service.js';
import { RoleGrantsService } from './role-grants.service.js';

@ApiTags('Employees')
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly grants: RoleGrantsService,
  ) {}

  @Get() @RequirePermission('employee.read')
  list(@Me() me: Principal, @Query() query: EmployeeQuery): Promise<EmployeePageDto> {
    return this.employees.list(me, query);
  }

  @Get('chart') @RequirePermission('employee.read')
  chart(@Me() me: Principal, @Query() query: OrgChartQuery): Promise<OrgChartDto> {
    return this.employees.chart(me, query);
  }

  /** Creates the account and emails an invitation to set a password. */
  @Post() @RequirePermission('employee.manage')
  invite(@Me() me: Principal, @Body() dto: CreateEmployeeDto): Promise<InvitedEmployeeDto> {
    return this.employees.invite(me, dto);
  }

  @Patch('me')
  updateOwn(@Me() me: Principal, @Body() dto: UpdateOwnProfileDto): Promise<EmployeeDto> {
    return this.employees.updateOwn(me, dto);
  }

  /** Viewing someone's employment details is itself recorded in the audit log. */
  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<EmployeeDto> {
    return this.employees.view(me, id);
  }

  @Patch(':id') @RequirePermission('employee.manage')
  update(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
  ): Promise<EmployeeDto> {
    return this.employees.update(me, id, dto);
  }

  /** Suspending or deactivating ends every session at once. */
  @Post(':id/status') @HttpCode(200) @RequirePermission('employee.manage')
  setStatus(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStatusDto,
  ): Promise<EmployeeDto> {
    return this.employees.setStatus(me, id, dto);
  }

  @Post(':id/invitation') @HttpCode(200) @RequirePermission('employee.manage')
  resendInvitation(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<InvitedEmployeeDto> {
    return this.employees.resendInvitation(me, id);
  }

  /** A new link to pass on by hand. Nothing is emailed. */
  @Post(':id/invitation/link') @HttpCode(200) @Header('Cache-Control', 'no-store') @RequirePermission('employee.manage')
  invitationLink(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<HandedLinkDto> {
    return this.employees.invitationLink(me, id);
  }

  /** A link to choose a new password, to pass on by hand. The person is told who made it. */
  @Post(':id/password/link') @HttpCode(200) @Header('Cache-Control', 'no-store') @RequirePermission('employee.manage')
  passwordLink(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<HandedLinkDto> {
    return this.employees.passwordLink(me, id);
  }

  @Post(':id/memberships') @RequirePermission('employee.manage')
  addMembership(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMembershipDto,
  ): Promise<EmployeeDto> {
    return this.employees.addMembership(me, id, dto);
  }

  @Delete(':id/memberships/:membershipId') @RequirePermission('employee.manage')
  removeMembership(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ): Promise<EmployeeDto> {
    return this.employees.removeMembership(me, id, membershipId);
  }

  @Post(':id/roles') @RequirePermission('role.assign')
  async grantRole(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GrantRoleDto,
  ): Promise<EmployeeDto> {
    await this.grants.grant(me, id, dto);
    return this.employees.get(me, id);
  }

  @Delete(':id/roles/:grantId') @RequirePermission('role.assign')
  async revokeRole(
    @Me() me: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('grantId', ParseUUIDPipe) grantId: string,
  ): Promise<EmployeeDto> {
    await this.grants.revoke(me, id, grantId);
    return this.employees.get(me, id);
  }

  @Delete(':id/sessions') @HttpCode(204) @RequirePermission('session.revoke')
  async revokeSessions(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.employees.revokeSessions(me, id);
  }
}
