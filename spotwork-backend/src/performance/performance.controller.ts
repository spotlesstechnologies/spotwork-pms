import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { KpisService } from './kpis.service.js';
import {
  CloseObjectiveDto,
  CreateCheckInDto,
  CreateKpiDto,
  CreateObjectiveDto,
  GoalPlacesDto,
  KpiDto,
  KpiPageDto,
  KpiQuery,
  ObjectiveDto,
  ObjectivePageDto,
  ObjectiveQuery,
  RecordKpiDto,
  UpdateKpiDto,
  UpdateObjectiveDto,
} from './objectives.dto.js';
import { ObjectivesService } from './objectives.service.js';
import {
  AcknowledgeDto,
  DevelopmentItemDto,
  FeedbackDto,
  FeedbackPageDto,
  FeedbackQuery,
  GiveFeedbackDto,
  LookedAfterPageDto,
  PeriodDto,
  PersonPerformanceDto,
  ReviewDto,
  ReviewPageDto,
  SaveDevelopmentItemDto,
  StartReviewDto,
  UpdateDevelopmentItemDto,
  WriteReviewDto,
  WriteSelfDto,
} from './people.dto.js';
import { PeopleService } from './people.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/**
 * No @RequirePermission: everyone has goals, and a line manager may hold no
 * role. The services answer only for what the caller may see.
 */
@ApiTags('Goals')
@Controller('objectives')
export class ObjectivesController {
  constructor(private readonly objectives: ObjectivesService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: ObjectiveQuery): Promise<ObjectivePageDto> {
    return this.objectives.list(me, query);
  }

  @Get('places')
  places(@Me() me: Principal): Promise<GoalPlacesDto> {
    return this.objectives.places(me);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateObjectiveDto): Promise<ObjectiveDto> {
    return this.objectives.create(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Id() id: string): Promise<ObjectiveDto> {
    return this.objectives.get(me, id);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Id() id: string, @Body() dto: UpdateObjectiveDto): Promise<ObjectiveDto> {
    return this.objectives.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Id() id: string): Promise<void> {
    return this.objectives.remove(me, id);
  }

  @Post(':id/check-ins')
  checkIn(@Me() me: Principal, @Id() id: string, @Body() dto: CreateCheckInDto): Promise<ObjectiveDto> {
    return this.objectives.checkIn(me, id, dto);
  }

  @Post(':id/close') @HttpCode(200)
  close(@Me() me: Principal, @Id() id: string, @Body() dto: CloseObjectiveDto): Promise<ObjectiveDto> {
    return this.objectives.close(me, id, dto);
  }

  @Post(':id/reopen') @HttpCode(200)
  reopen(@Me() me: Principal, @Id() id: string): Promise<ObjectiveDto> {
    return this.objectives.reopen(me, id);
  }
}

@ApiTags('Goals')
@Controller('kpis')
export class KpisController {
  constructor(private readonly kpis: KpisService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: KpiQuery): Promise<KpiPageDto> {
    return this.kpis.list(me, query);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateKpiDto): Promise<KpiDto> {
    return this.kpis.create(me, dto);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Id() id: string, @Body() dto: UpdateKpiDto): Promise<KpiDto> {
    return this.kpis.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  archive(@Me() me: Principal, @Id() id: string): Promise<void> {
    return this.kpis.archive(me, id);
  }

  /** Enters the figure of one week or month, or corrects it. */
  @Post(':id/values') @HttpCode(200)
  enter(@Me() me: Principal, @Id() id: string, @Body() dto: RecordKpiDto): Promise<KpiDto> {
    return this.kpis.enter(me, id, dto);
  }
}

@ApiTags('Performance')
@Controller('performance')
export class PerformanceController {
  constructor(private readonly people: PeopleService) {}

  /** People the caller looks after. */
  @Get('people')
  list(@Me() me: Principal, @Query() query: PageQuery): Promise<LookedAfterPageDto> {
    return this.people.list(me, query);
  }

  @Get('people/:id')
  person(@Me() me: Principal, @Id() id: string, @Query() query: PeriodDto): Promise<PersonPerformanceDto> {
    return this.people.person(me, id, query);
  }

  @Post('people/:id/development')
  addItem(@Me() me: Principal, @Id() id: string, @Body() dto: SaveDevelopmentItemDto): Promise<DevelopmentItemDto> {
    return this.people.addItem(me, id, dto);
  }

  @Patch('development/:id')
  updateItem(@Me() me: Principal, @Id() id: string, @Body() dto: UpdateDevelopmentItemDto): Promise<DevelopmentItemDto> {
    return this.people.updateItem(me, id, dto);
  }

  @Delete('development/:id') @HttpCode(204)
  removeItem(@Me() me: Principal, @Id() id: string): Promise<void> {
    return this.people.removeItem(me, id);
  }

  @Get('feedback')
  feedback(@Me() me: Principal, @Query() query: FeedbackQuery): Promise<FeedbackPageDto> {
    return this.people.feedback(me, query);
  }

  @Post('feedback')
  give(@Me() me: Principal, @Body() dto: GiveFeedbackDto): Promise<FeedbackDto> {
    return this.people.give(me, dto);
  }

  @Delete('feedback/:id') @HttpCode(204)
  removeFeedback(@Me() me: Principal, @Id() id: string): Promise<void> {
    return this.people.removeFeedback(me, id);
  }

  @Get('reviews')
  reviews(@Me() me: Principal, @Query() query: PageQuery): Promise<ReviewPageDto> {
    return this.people.reviews(me, query);
  }

  @Post('reviews')
  start(@Me() me: Principal, @Body() dto: StartReviewDto): Promise<ReviewDto> {
    return this.people.start(me, dto);
  }

  @Get('reviews/:id')
  review(@Me() me: Principal, @Id() id: string): Promise<ReviewDto> {
    return this.people.review(me, id);
  }

  @Patch('reviews/:id')
  write(@Me() me: Principal, @Id() id: string, @Body() dto: WriteReviewDto): Promise<ReviewDto> {
    return this.people.write(me, id, dto);
  }

  @Delete('reviews/:id') @HttpCode(204)
  cancel(@Me() me: Principal, @Id() id: string): Promise<void> {
    return this.people.cancel(me, id);
  }

  /** The part that the person writes about themselves. */
  @Post('reviews/:id/self') @HttpCode(200)
  writeSelf(@Me() me: Principal, @Id() id: string, @Body() dto: WriteSelfDto): Promise<ReviewDto> {
    return this.people.writeSelf(me, id, dto);
  }

  @Post('reviews/:id/share') @HttpCode(200)
  share(@Me() me: Principal, @Id() id: string): Promise<ReviewDto> {
    return this.people.share(me, id);
  }

  @Post('reviews/:id/acknowledge') @HttpCode(200)
  acknowledge(@Me() me: Principal, @Id() id: string, @Body() dto: AcknowledgeDto): Promise<ReviewDto> {
    return this.people.acknowledge(me, id, dto);
  }
}
