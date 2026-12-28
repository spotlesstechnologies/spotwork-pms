import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import {
  AttendanceExportQuery,
  AttendanceQuery,
  ClockEntryDto,
  ClockInDto,
  CorrectDayDto,
  CorrectionDto,
  CreateTimeEntryDto,
  MyAttendanceDto,
  PeriodQuery,
  PersonAttendancePageDto,
  PersonTimesheetPageDto,
  SendTimesheetDto,
  TeamAttendanceQuery,
  TeamTimesheetsQuery,
  TimesheetDto,
  UpdateTimeEntryDto,
  WeekQuery,
} from './attendance.dto.js';
import { AttendanceService } from './attendance.service.js';
import {
  AdjustLeaveDto,
  AskLeaveDto,
  AssignScheduleDto,
  AwayListDto,
  AwayQuery,
  CreateHolidayDto,
  CreateLeaveTypeDto,
  LeaveBalanceDto,
  LeaveDto,
  MyLeaveDto,
  PeopleLeaveQuery,
  PersonLeavePageDto,
  SaveScheduleDto,
  UpdateLeaveTypeDto,
  WorkforceSetupDto,
  YearQuery,
} from './leave.dto.js';
import { LeaveService } from './leave.service.js';
import { TimesheetsService } from './timesheets.service.js';
import { WorkforceSetupService } from './workforce-setup.service.js';

/**
 * No @RequirePermission on what people do for themselves, or on lists of those
 * they look after: a line manager may hold no role. The services answer only
 * for the caller, their direct reports, and those a role covers.
 */
@ApiTags('Leave')
@Controller('leave')
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Get('mine')
  mine(@Me() me: Principal, @Query() { year }: YearQuery): Promise<MyLeaveDto> {
    return this.leave.mine(me, year);
  }

  @Get('away')
  away(@Me() me: Principal, @Query() query: AwayQuery): Promise<AwayListDto> {
    return this.leave.away(me, query);
  }

  @Get('people')
  people(@Me() me: Principal, @Query() query: PeopleLeaveQuery): Promise<PersonLeavePageDto> {
    return this.leave.people(me, query);
  }

  @Post()
  ask(@Me() me: Principal, @Body() dto: AskLeaveDto): Promise<LeaveDto> {
    return this.leave.ask(me, dto);
  }

  @Post('adjustments')
  @RequirePermission('workforce.manage')
  adjust(@Me() me: Principal, @Body() dto: AdjustLeaveDto): Promise<LeaveBalanceDto[]> {
    return this.leave.adjust(me, dto);
  }

  @Patch(':id')
  change(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AskLeaveDto): Promise<LeaveDto> {
    return this.leave.change(me, id, dto);
  }

  @Post(':id/cancel') @HttpCode(200)
  cancel(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<LeaveDto> {
    return this.leave.cancel(me, id);
  }
}

@ApiTags('Attendance')
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('mine')
  mine(@Me() me: Principal, @Query() query: AttendanceQuery): Promise<MyAttendanceDto> {
    return this.attendance.mine(me, query);
  }

  @Get('team')
  team(@Me() me: Principal, @Query() query: TeamAttendanceQuery): Promise<PersonAttendancePageDto> {
    return this.attendance.team(me, query);
  }

  /** One row for each person and day. */
  @Get('export')
  @RequirePermission('workforce.manage')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ content: { 'text/csv': { schema: { type: 'string' } } } })
  export(@Me() me: Principal, @Query() query: AttendanceExportQuery): Promise<string> {
    return this.attendance.export(me, query);
  }

  @Post('clock-in')
  clockIn(@Me() me: Principal, @Body() dto: ClockInDto): Promise<ClockEntryDto> {
    return this.attendance.clockIn(me, dto);
  }

  @Post('clock-out') @HttpCode(200)
  clockOut(@Me() me: Principal): Promise<ClockEntryDto> {
    return this.attendance.clockOut(me);
  }

  /** Asks the line manager to agree to a change of one day. */
  @Post('corrections')
  correct(@Me() me: Principal, @Body() dto: CorrectDayDto): Promise<CorrectionDto> {
    return this.attendance.correct(me, dto);
  }
}

@ApiTags('Timesheets')
@Controller('timesheets')
export class TimesheetsController {
  constructor(private readonly timesheets: TimesheetsService) {}

  @Get('week')
  week(@Me() me: Principal, @Query() query: WeekQuery): Promise<TimesheetDto> {
    return this.timesheets.week(me, query);
  }

  @Get('team')
  team(@Me() me: Principal, @Query() query: TeamTimesheetsQuery): Promise<PersonTimesheetPageDto> {
    return this.timesheets.team(me, query);
  }

  /** Approved hours, for payroll. */
  @Get('export')
  @RequirePermission('workforce.manage')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ content: { 'text/csv': { schema: { type: 'string' } } } })
  export(@Me() me: Principal, @Query() query: PeriodQuery): Promise<string> {
    return this.timesheets.export(me, query);
  }

  @Post('entries')
  add(@Me() me: Principal, @Body() dto: CreateTimeEntryDto): Promise<TimesheetDto> {
    return this.timesheets.add(me, dto);
  }

  @Patch('entries/:id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTimeEntryDto): Promise<TimesheetDto> {
    return this.timesheets.update(me, id, dto);
  }

  @Delete('entries/:id')
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<TimesheetDto> {
    return this.timesheets.remove(me, id);
  }

  @Post('send') @HttpCode(200)
  send(@Me() me: Principal, @Body() dto: SendTimesheetDto): Promise<TimesheetDto> {
    return this.timesheets.send(me, dto.weekStart);
  }
}

@ApiTags('Workforce setup')
@Controller('workforce')
export class WorkforceSetupController {
  constructor(private readonly setup: WorkforceSetupService) {}

  /** Kinds of leave, holidays and hours of work. */
  @Get('setup')
  get(@Me() me: Principal): Promise<WorkforceSetupDto> {
    return this.setup.get(me);
  }

  @Post('leave-types')
  @RequirePermission('workforce.manage')
  addLeaveType(@Me() me: Principal, @Body() dto: CreateLeaveTypeDto): Promise<WorkforceSetupDto> {
    return this.setup.addLeaveType(me, dto);
  }

  @Patch('leave-types/:id')
  @RequirePermission('workforce.manage')
  updateLeaveType(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeaveTypeDto): Promise<WorkforceSetupDto> {
    return this.setup.updateLeaveType(me, id, dto);
  }

  @Post('holidays')
  @RequirePermission('workforce.manage')
  addHoliday(@Me() me: Principal, @Body() dto: CreateHolidayDto): Promise<WorkforceSetupDto> {
    return this.setup.addHoliday(me, dto);
  }

  @Delete('holidays/:id')
  @RequirePermission('workforce.manage')
  removeHoliday(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WorkforceSetupDto> {
    return this.setup.removeHoliday(me, id);
  }

  @Post('schedules')
  @RequirePermission('workforce.manage')
  addSchedule(@Me() me: Principal, @Body() dto: SaveScheduleDto): Promise<WorkforceSetupDto> {
    return this.setup.saveSchedule(me, dto);
  }

  @Patch('schedules/:id')
  @RequirePermission('workforce.manage')
  updateSchedule(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveScheduleDto): Promise<WorkforceSetupDto> {
    return this.setup.saveSchedule(me, dto, id);
  }

  /** Whose hours differ from the usual ones. */
  @Post('schedules/assign') @HttpCode(200)
  @RequirePermission('workforce.manage')
  assign(@Me() me: Principal, @Body() dto: AssignScheduleDto): Promise<WorkforceSetupDto> {
    return this.setup.assign(me, dto);
  }
}
