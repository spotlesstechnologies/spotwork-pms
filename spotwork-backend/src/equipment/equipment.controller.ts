import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { CreateEquipmentDto, EquipmentDto, EquipmentPageDto, EquipmentQuery, GiveEquipmentDto, MyEquipmentDto, RetireEquipmentDto, ReturnEquipmentDto, UpdateEquipmentDto } from './equipment.dto.js';
import { EquipmentService } from './equipment.service.js';

@ApiTags('Equipment')
@Controller('equipment')
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Get() @RequirePermission('equipment.manage')
  list(@Me() me: Principal, @Query() query: EquipmentQuery): Promise<EquipmentPageDto> {
    return this.equipment.list(me, query);
  }

  /** What the caller has, whatever their role. */
  @Get('mine')
  mine(@Me() me: Principal): Promise<MyEquipmentDto> {
    return this.equipment.mine(me);
  }

  @Post('loans/:loanId/confirm') @HttpCode(204)
  confirm(@Me() me: Principal, @Param('loanId', ParseUUIDPipe) loanId: string): Promise<void> {
    return this.equipment.confirm(me, loanId);
  }

  @Post() @RequirePermission('equipment.manage')
  create(@Me() me: Principal, @Body() dto: CreateEquipmentDto): Promise<EquipmentDto> {
    return this.equipment.create(me, dto);
  }

  @Get(':id') @RequirePermission('equipment.manage')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<EquipmentDto> {
    return this.equipment.get(me, id);
  }

  @Patch(':id') @RequirePermission('equipment.manage')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEquipmentDto): Promise<EquipmentDto> {
    return this.equipment.update(me, id, dto);
  }

  @Post(':id/retire') @HttpCode(200) @RequirePermission('equipment.manage')
  retire(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RetireEquipmentDto): Promise<EquipmentDto> {
    return this.equipment.retire(me, id, dto);
  }

  @Post(':id/give') @HttpCode(200) @RequirePermission('equipment.manage')
  give(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GiveEquipmentDto): Promise<EquipmentDto> {
    return this.equipment.give(me, id, dto);
  }

  @Post(':id/return') @HttpCode(200) @RequirePermission('equipment.manage')
  takeBack(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReturnEquipmentDto): Promise<EquipmentDto> {
    return this.equipment.takeBack(me, id, dto);
  }
}
