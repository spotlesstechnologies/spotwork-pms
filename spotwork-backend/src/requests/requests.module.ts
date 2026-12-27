import { Global, Module } from '@nestjs/common';
import { OrganisationModule } from '../organisation/organisation.module.js';
import { RequestSetupService } from './request-setup.service.js';
import { RequestsController, RequestTypesController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

/** Global, because leave, timesheets and forms ask for decisions too. */
@Global()
@Module({
  imports: [OrganisationModule],
  controllers: [RequestsController, RequestTypesController],
  providers: [RequestsService, RequestSetupService],
  exports: [RequestsService],
})
export class RequestsModule {}
