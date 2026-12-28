import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { ExportReportDto, ForecastListDto, ForecastQuery, MetricListDto, ReportResultDto, ReportSettingsDto, SavedReportDto, SavedReportListDto, SaveReportDto, UpdateReportDto } from './analytics.dto.js';
import { AnalyticsService } from './analytics.service.js';
import { SavedReportsService } from './saved-reports.service.js';

/** The permission opens the pages; every figure is then limited to what the caller may see. */
@ApiTags('Analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly saved: SavedReportsService,
  ) {}

  /** What can be reported, with how each figure is worked out. */
  @Get('metrics') @RequirePermission('analytics.view')
  metrics(@Me() me: Principal): MetricListDto {
    return this.analytics.metrics(me);
  }

  @Post('run') @HttpCode(200) @RequirePermission('analytics.view')
  run(@Me() me: Principal, @Body() dto: ReportSettingsDto): Promise<ReportResultDto> {
    return this.analytics.run(me, dto);
  }

  @Post('export') @HttpCode(200) @RequirePermission('analytics.view')
  @ApiOkResponse({ content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } })
  async export(@Me() me: Principal, @Body() dto: ExportReportDto): Promise<StreamableFile> {
    const { type, name, body } = await this.analytics.export(me, dto);
    return new StreamableFile(body, { type, disposition: `attachment; filename="${name}"` });
  }

  /** When open work would be finished if it went on as in the last weeks. An estimate, not a promise. */
  @Get('forecast') @RequirePermission('analytics.view')
  forecast(@Me() me: Principal, @Query() query: ForecastQuery): Promise<ForecastListDto> {
    return this.analytics.forecast(me, query);
  }

  @Get('reports') @RequirePermission('analytics.view')
  list(@Me() me: Principal): Promise<SavedReportListDto> {
    return this.saved.list(me);
  }

  @Post('reports') @RequirePermission('analytics.view')
  save(@Me() me: Principal, @Body() dto: SaveReportDto): Promise<SavedReportDto> {
    return this.saved.save(me, dto);
  }

  @Patch('reports/:id') @RequirePermission('analytics.view')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReportDto): Promise<SavedReportDto> {
    return this.saved.update(me, id, dto);
  }

  @Delete('reports/:id') @HttpCode(204) @RequirePermission('analytics.view')
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.saved.remove(me, id);
  }
}
