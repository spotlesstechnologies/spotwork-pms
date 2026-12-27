import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import {
  AnsweredDto,
  AnswerFormDto,
  ChangeFormStateDto,
  CreateFormDto,
  FormDto,
  FormPageDto,
  FormQuery,
  FormResponsePageDto,
  FormResultsDto,
  FormTemplateListDto,
  UpdateFormDto,
} from './forms.dto.js';
import { FormsService } from './forms.service.js';

/**
 * No @RequirePermission on most: everyone answers forms, and someone asked to
 * read the answers may hold no role. The service decides for each form.
 */
@ApiTags('Forms')
@Controller('forms')
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: FormQuery): Promise<FormPageDto> {
    return this.forms.list(me, query);
  }

  @Get('templates')
  @RequirePermission('form.manage')
  templates(@Me() me: Principal): Promise<FormTemplateListDto> {
    return this.forms.templates(me);
  }

  @Post()
  @RequirePermission('form.manage')
  create(@Me() me: Principal, @Body() dto: CreateFormDto): Promise<FormDto> {
    return this.forms.create(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<FormDto> {
    return this.forms.get(me, id);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFormDto): Promise<FormDto> {
    return this.forms.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.forms.remove(me, id);
  }

  @Post(':id/copy')
  @RequirePermission('form.manage')
  copy(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<FormDto> {
    return this.forms.copy(me, id);
  }

  @Post(':id/state') @HttpCode(200)
  changeState(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeFormStateDto): Promise<FormDto> {
    return this.forms.changeState(me, id, dto);
  }

  /** For a form whose owner has left the company. */
  @Post(':id/take-over') @HttpCode(200)
  @RequirePermission('form.manage')
  takeOver(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<FormDto> {
    return this.forms.takeOver(me, id);
  }

  @Post(':id/responses')
  answer(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswerFormDto): Promise<AnsweredDto> {
    return this.forms.answer(me, id, dto);
  }

  @Get(':id/responses')
  responses(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() query: PageQuery): Promise<FormResponsePageDto> {
    return this.forms.responses(me, id, query);
  }

  @Get(':id/results')
  results(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<FormResultsDto> {
    return this.forms.results(me, id);
  }

  @Get(':id/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ content: { 'text/csv': { schema: { type: 'string' } } } })
  export(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<string> {
    return this.forms.export(me, id);
  }
}
