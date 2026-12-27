import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { RequestSetupService } from './request-setup.service.js';
import {
  CreateDelegationDto,
  CreateRequestDto,
  CreateRequestTypeDto,
  DecideRequestDto,
  DelegationsDto,
  EscalateRequestDto,
  ReassignRequestDto,
  RequestCountsDto,
  RequestDto,
  RequestNoteDto,
  RequestPageDto,
  RequestQuery,
  RequestTypeDto,
  RequestTypeListDto,
  ResubmitRequestDto,
  UpdateRequestTypeDto,
} from './requests.dto.js';
import { RequestsService } from './requests.service.js';

/**
 * No @RequirePermission: everyone may ask, and an approver may hold no role at
 * all. The service answers only for requests the caller takes part in or runs.
 */
@ApiTags('Requests')
@Controller('requests')
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly setup: RequestSetupService,
  ) {}

  @Get()
  list(@Me() me: Principal, @Query() query: RequestQuery): Promise<RequestPageDto> {
    return this.requests.list(me, query);
  }

  @Get('counts')
  counts(@Me() me: Principal): Promise<RequestCountsDto> {
    return this.requests.counts(me);
  }

  /** The kinds of request the caller can send. */
  @Get('types')
  types(@Me() me: Principal): Promise<RequestTypeListDto> {
    return this.setup.available(me);
  }

  /** Who decides in the caller's place, and whose place the caller takes. */
  @Get('delegations')
  delegations(@Me() me: Principal): Promise<DelegationsDto> {
    return this.setup.delegations(me);
  }

  @Post('delegations')
  delegate(@Me() me: Principal, @Body() dto: CreateDelegationDto): Promise<DelegationsDto> {
    return this.setup.delegate(me, dto);
  }

  @Delete('delegations/:delegationId')
  endDelegation(@Me() me: Principal, @Param('delegationId', ParseUUIDPipe) id: string): Promise<DelegationsDto> {
    return this.setup.endDelegation(me, id);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateRequestDto): Promise<RequestDto> {
    return this.requests.create(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<RequestDto> {
    return this.requests.get(me, id);
  }

  @Post(':id/decision') @HttpCode(200)
  decide(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideRequestDto): Promise<RequestDto> {
    return this.requests.decide(me, id, dto);
  }

  /** Passes it to the manager of whoever is asked now. */
  @Post(':id/escalate') @HttpCode(200)
  escalate(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EscalateRequestDto): Promise<RequestDto> {
    return this.requests.escalate(me, id, dto);
  }

  @Post(':id/reassign') @HttpCode(200)
  reassign(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReassignRequestDto): Promise<RequestDto> {
    return this.requests.reassign(me, id, dto);
  }

  @Post(':id/resubmit') @HttpCode(200)
  resubmit(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResubmitRequestDto): Promise<RequestDto> {
    return this.requests.resubmit(me, id, dto);
  }

  @Post(':id/withdraw') @HttpCode(200)
  withdraw(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<RequestDto> {
    return this.requests.withdraw(me, id);
  }

  @Post(':id/notes')
  note(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestNoteDto): Promise<RequestDto> {
    return this.requests.note(me, id, dto.note);
  }
}

@ApiTags('Requests')
@Controller('request-types')
@RequirePermission('request.manage')
export class RequestTypesController {
  constructor(private readonly setup: RequestSetupService) {}

  @Get()
  list(@Me() me: Principal): Promise<RequestTypeListDto> {
    return this.setup.managed(me);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateRequestTypeDto): Promise<RequestTypeDto> {
    return this.setup.create(me, dto);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRequestTypeDto): Promise<RequestTypeDto> {
    return this.setup.update(me, id, dto);
  }
}
