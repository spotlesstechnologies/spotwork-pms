import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { AvailabilityDto, AvailabilityQueryDto, CancelEventDto, CreateEventDto, EventDetailDto, EventListDto, EventQuery, ReplyDto, UpdateEventDto } from './events.dto.js';
import { EventsService } from './events.service.js';

/** No @RequirePermission: everyone has a calendar. The service answers only for events the caller is part of. */
@ApiTags('Calendar')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  /** The caller's own events, invitations they have not refused, and those of the places they work. */
  @Get()
  list(@Me() me: Principal, @Query() query: EventQuery): Promise<EventListDto> {
    return this.events.list(me, query);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateEventDto): Promise<EventDetailDto> {
    return this.events.create(me, dto);
  }

  /** When colleagues are busy, without saying why. */
  @Post('availability') @HttpCode(200)
  availability(@Me() me: Principal, @Body() dto: AvailabilityQueryDto): Promise<AvailabilityDto> {
    return this.events.availability(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<EventDetailDto> {
    return this.events.get(me, id);
  }

  @Patch(':id')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEventDto): Promise<EventDetailDto> {
    return this.events.update(me, id, dto);
  }

  @Post(':id/cancel') @HttpCode(200)
  cancel(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelEventDto): Promise<EventDetailDto> {
    return this.events.cancel(me, id, dto.day);
  }

  @Post(':id/reply') @HttpCode(200)
  reply(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto): Promise<EventDetailDto> {
    return this.events.reply(me, id, dto.reply);
  }
}
