import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { ExecutiveOverviewDto } from './executive.dto.js';
import { ExecutiveService } from './executive.service.js';

@ApiTags('Executive')
@Controller('executive')
export class ExecutiveController {
  constructor(private readonly executive: ExecutiveService) {}

  @Get('overview') @RequirePermission('executive.view')
  overview(@Me() me: Principal): Promise<ExecutiveOverviewDto> {
    return this.executive.overview(me);
  }
}
