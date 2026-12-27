import { Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { FormsController } from './forms.controller.js';
import { FormsService } from './forms.service.js';

@Module({ imports: [OrganisationModule], controllers: [FormsController], providers: [FormsService] })
export class FormsModule {}
