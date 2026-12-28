import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { AddHrEntryDto, ChooseReaderDto, CloseHrCaseDto, CreateHrCaseDto, HrCaseCreatedDto, HrCaseDto, HrCasePageDto, HrCaseQuery, HrReadersDto, MyHrCaseDto, MyHrCasesDto, RaiseHrCaseDto, ReplyHrCaseDto, UpdateHrCaseDto } from './hr-cases.dto.js';
import { HrCasesService } from './hr-cases.service.js';

@ApiTags('HR cases')
@Controller('hr-cases')
export class HrCasesController {
  constructor(private readonly cases: HrCasesService) {}

  /** The caller's own: what they raised, and what HR shared with them. */
  @Get('mine')
  mine(@Me() me: Principal): Promise<MyHrCasesDto> {
    return this.cases.mine(me);
  }

  @Get('mine/readers')
  readers(@Me() me: Principal): Promise<HrReadersDto> {
    return this.cases.readers(me);
  }

  @Get('mine/:id')
  myCase(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<MyHrCaseDto> {
    return this.cases.myCase(me, id);
  }

  @Post('mine')
  raise(@Me() me: Principal, @Body() dto: RaiseHrCaseDto): Promise<HrCaseCreatedDto> {
    return this.cases.raise(me, dto);
  }

  @Post('mine/:id/entries') @HttpCode(204)
  reply(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyHrCaseDto): Promise<void> {
    return this.cases.reply(me, id, dto);
  }

  @Post('mine/:id/reader') @HttpCode(204)
  chooseReader(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChooseReaderDto): Promise<void> {
    return this.cases.chooseReader(me, id, dto);
  }

  @Get() @RequirePermission('hr_case.manage')
  list(@Me() me: Principal, @Query() query: HrCaseQuery): Promise<HrCasePageDto> {
    return this.cases.list(me, query);
  }

  @Post() @RequirePermission('hr_case.manage')
  create(@Me() me: Principal, @Body() dto: CreateHrCaseDto): Promise<HrCaseCreatedDto> {
    return this.cases.create(me, dto);
  }

  @Get(':id') @RequirePermission('hr_case.manage')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<HrCaseDto> {
    return this.cases.get(me, id);
  }

  @Patch(':id') @HttpCode(204) @RequirePermission('hr_case.manage')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHrCaseDto): Promise<void> {
    return this.cases.update(me, id, dto);
  }

  @Post(':id/entries') @HttpCode(204) @RequirePermission('hr_case.manage')
  addEntry(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddHrEntryDto): Promise<void> {
    return this.cases.addEntry(me, id, dto);
  }

  @Post(':id/close') @HttpCode(204) @RequirePermission('hr_case.manage')
  close(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseHrCaseDto): Promise<void> {
    return this.cases.close(me, id, dto);
  }

  @Post(':id/reopen') @HttpCode(204) @RequirePermission('hr_case.manage')
  reopen(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.cases.reopen(me, id);
  }

  @Delete(':id') @HttpCode(204) @RequirePermission('hr_case.manage')
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.cases.remove(me, id);
  }
}
