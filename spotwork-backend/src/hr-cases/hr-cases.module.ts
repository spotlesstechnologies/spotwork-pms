import { Module } from '@nestjs/common';
import { HrCasesController } from './hr-cases.controller.js';
import { HrCasesService } from './hr-cases.service.js';

@Module({ controllers: [HrCasesController], providers: [HrCasesService] })
export class HrCasesModule {}
