import { Module } from '@nestjs/common';
import { AttendanceService } from './attendance.service.js';
import { LeaveService } from './leave.service.js';
import { TimesheetsService } from './timesheets.service.js';
import { WorkforceSetupService } from './workforce-setup.service.js';
import { AttendanceController, LeaveController, TimesheetsController, WorkforceSetupController } from './workforce.controller.js';

@Module({
  controllers: [LeaveController, AttendanceController, TimesheetsController, WorkforceSetupController],
  providers: [LeaveService, AttendanceService, TimesheetsService, WorkforceSetupService],
})
export class WorkforceModule {}
