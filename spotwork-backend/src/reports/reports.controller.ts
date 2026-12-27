import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import {
  DayQuery,
  MyReportsDto,
  OverseenDayQuery,
  OverseenPeopleQuery,
  PersonDayPageDto,
  ReportCommentBodyDto,
  ReportDayDto,
  ReportDraftDto,
  ReportDto,
  ReviewReportDto,
  SubmitReportDto,
  WaitingReportsDto,
} from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/**
 * No @RequirePermission: everyone writes their own report, and a line manager
 * may hold no role at all. The service answers only for the caller's own
 * reports and those of people they oversee.
 */
@ApiTags('Daily reports')
@Controller('daily-reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** The caller's own reports, newest first, and what they still owe. */
  @Get('mine')
  mine(@Me() me: Principal, @Query() query: PageQuery): Promise<MyReportsDto> {
    return this.reports.mine(me, query);
  }

  /** What a report for that day would list, and what was already sent. */
  @Get('draft')
  draft(@Me() me: Principal, @Query() query: DayQuery): Promise<ReportDraftDto> {
    return this.reports.draft(me, query.date);
  }

  /** From the caller's direct reports. */
  @Get('waiting')
  waiting(@Me() me: Principal): Promise<WaitingReportsDto> {
    return this.reports.waiting(me);
  }

  /** Figures for one day across everyone the caller oversees. */
  @Get('day')
  day(@Me() me: Principal, @Query() query: OverseenDayQuery): Promise<ReportDayDto> {
    return this.reports.day(me, query);
  }

  /** The people behind those figures. */
  @Get()
  people(@Me() me: Principal, @Query() query: OverseenPeopleQuery): Promise<PersonDayPageDto> {
    return this.reports.people(me, query);
  }

  /** Sends the report for a day, replacing one that is not yet approved. */
  @Post() @HttpCode(200)
  submit(@Me() me: Principal, @Body() dto: SubmitReportDto): Promise<ReportDto> {
    return this.reports.submit(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<ReportDto> {
    return this.reports.get(me, id);
  }

  @Post(':id/review') @HttpCode(200)
  review(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewReportDto): Promise<ReportDto> {
    return this.reports.review(me, id, dto);
  }

  @Post(':id/comments')
  comment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportCommentBodyDto): Promise<ReportDto> {
    return this.reports.comment(me, id, dto.body);
  }
}
