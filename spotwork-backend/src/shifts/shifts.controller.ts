import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { CopiedShiftsDto, CopyShiftsDto, CreateShiftsDto, MyShiftsDto, OfferShiftDto, PublishedShiftsDto, PublishShiftsDto, ShiftListDto, ShiftRangeQuery, ShiftWeekDto, ShiftWeekQuery, UpdateShiftDto } from './shifts.dto.js';
import { AnswerSwapDto, AskSwapDto, DecideSwapDto, MySwapsDto, ShiftColleaguesDto, SwapsToDecideDto } from './shift-swaps.dto.js';
import { ShiftSwapsService } from './shift-swaps.service.js';
import { ShiftsService } from './shifts.service.js';

/** No @RequirePermission: a line manager plans for direct reports and may hold no role. The service answers only for them, and for whom a role covers. */
@ApiTags('Shifts')
@Controller('shifts')
export class ShiftsController {
  constructor(
    private readonly shifts: ShiftsService,
    private readonly swaps: ShiftSwapsService,
  ) {}

  @Get('week')
  week(@Me() me: Principal, @Query() query: ShiftWeekQuery): Promise<ShiftWeekDto> {
    return this.shifts.week(me, query);
  }

  @Get('mine')
  mine(@Me() me: Principal): Promise<MyShiftsDto> {
    return this.shifts.mine(me);
  }

  @Get('calendar')
  calendar(@Me() me: Principal, @Query() query: ShiftRangeQuery): Promise<ShiftListDto> {
    return this.shifts.between(me, query);
  }

  @Get('swaps/mine')
  async mySwaps(@Me() me: Principal): Promise<MySwapsDto> {
    const items = await this.swaps.mine(me);
    return { items, total: items.length };
  }

  /** Those the caller may decide. */
  @Get('swaps')
  async swapsToDecide(@Me() me: Principal): Promise<SwapsToDecideDto> {
    const items = await this.swaps.toDecide(me);
    return { items, total: items.length };
  }

  @Post('swaps/:id/answer') @HttpCode(204)
  answerSwap(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() { accept }: AnswerSwapDto): Promise<void> {
    return this.swaps.answer(me, id, accept);
  }

  @Post('swaps/:id/withdraw') @HttpCode(204)
  withdrawSwap(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.swaps.withdraw(me, id);
  }

  @Post('swaps/:id/decide') @HttpCode(204)
  decideSwap(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideSwapDto): Promise<void> {
    return this.swaps.decide(me, id, dto);
  }

  @Get(':id/colleagues')
  colleagues(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<ShiftColleaguesDto> {
    return this.swaps.colleagues(me, id);
  }

  @Post(':id/swap') @HttpCode(204)
  askSwap(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AskSwapDto): Promise<void> {
    return this.swaps.ask(me, id, dto);
  }

  @Post() @HttpCode(204)
  create(@Me() me: Principal, @Body() dto: CreateShiftsDto): Promise<void> {
    return this.shifts.create(me, dto);
  }

  @Post('publish') @HttpCode(200)
  publish(@Me() me: Principal, @Body() dto: PublishShiftsDto): Promise<PublishedShiftsDto> {
    return this.shifts.publish(me, dto);
  }

  @Post('copy') @HttpCode(200)
  copy(@Me() me: Principal, @Body() dto: CopyShiftsDto): Promise<CopiedShiftsDto> {
    return this.shifts.copy(me, dto);
  }

  @Patch(':id') @HttpCode(204)
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateShiftDto): Promise<void> {
    return this.shifts.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.shifts.remove(me, id);
  }

  @Post(':id/offer') @HttpCode(204)
  offer(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() { offer }: OfferShiftDto): Promise<void> {
    return this.shifts.offer(me, id, offer);
  }
}
