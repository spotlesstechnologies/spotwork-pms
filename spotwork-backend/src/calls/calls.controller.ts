import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CallDto, CallListDto, CallSetupDto, SeatDto, SendSignalDto, SignalListDto, SignalQuery, StartCallDto } from './calls.dto.js';
import { CallsService } from './calls.service.js';

const Id = () => Param('id', ParseUUIDPipe);

/** Between the people of a conversation, and nobody else. See ADR 0030. */
@ApiTags('Calls')
@Controller('calls')
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get('setup')
  setup(@Me() me: Principal): CallSetupDto {
    return this.calls.setup(me);
  }

  /** The caller's calls that ring or are under way. */
  @Get('current')
  current(@Me() me: Principal): Promise<CallListDto> {
    return this.calls.current(me);
  }

  /** Rings everyone in a conversation who is online, or joins the call a group already has. It is over at once when nobody can be reached. */
  @Post()
  start(@Me() me: Principal, @Body() dto: StartCallDto): Promise<CallDto> {
    return this.calls.start(me, dto);
  }

  @Get(':id')
  get(@Me() me: Principal, @Id() id: string): Promise<CallDto> {
    return this.calls.get(me, id);
  }

  /** Answers, or joins a group call that is under way. */
  @Post(':id/answer') @HttpCode(200)
  answer(@Me() me: Principal, @Id() id: string, @Body() dto: SeatDto): Promise<CallDto> {
    return this.calls.answer(me, id, dto.seat);
  }

  /** Leaves, declines, or stops ringing. A group call goes on while two are left. */
  @Post(':id/end') @HttpCode(200)
  end(@Me() me: Principal, @Id() id: string): Promise<CallDto> {
    return this.calls.end(me, id);
  }

  /** Said every so often by a window that takes part, so that a call does not outlive it. */
  @Post(':id/here') @HttpCode(200)
  here(@Me() me: Principal, @Id() id: string, @Body() dto: SeatDto): Promise<CallDto> {
    return this.calls.here(me, id, dto.seat);
  }

  /** Passes on what two browsers need in order to reach each other. Never the call itself. */
  @Post(':id/signals') @HttpCode(204)
  signal(@Me() me: Principal, @Id() id: string, @Body() dto: SendSignalDto): Promise<void> {
    return this.calls.signal(me, id, dto);
  }

  @Get(':id/signals')
  signals(@Me() me: Principal, @Id() id: string, @Query() query: SignalQuery): Promise<SignalListDto> {
    return this.calls.signals(me, id, query);
  }
}
