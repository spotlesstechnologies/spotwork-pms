import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { ShiftSwapsService } from './shift-swaps.service.js';
import { ShiftsController } from './shifts.controller.js';
import { ShiftsService } from './shifts.service.js';

@Module({ imports: [OrganisationModule], controllers: [ShiftsController], providers: [ShiftsService, ShiftSwapsService] })
export class ShiftsModule {}
