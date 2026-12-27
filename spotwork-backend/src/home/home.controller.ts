import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HomeLayoutDto } from './home.dto.js';

/** Concerns the caller's own page only. */
@ApiTags('Home')
@Controller('home')
export class HomeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('layout')
  async layout(@Me() me: Principal): Promise<HomeLayoutDto> {
    const saved = await this.prisma.homeLayout.findUnique({ where: { userId: me.userId } });
    return { order: saved?.order ?? [], hidden: saved?.hidden ?? [] };
  }

  @Patch('layout')
  async arrange(@Me() me: Principal, @Body() { order, hidden }: HomeLayoutDto): Promise<HomeLayoutDto> {
    await this.prisma.homeLayout.upsert({ where: { userId: me.userId }, create: { userId: me.userId, order, hidden }, update: { order, hidden } });
    return { order, hidden };
  }
}
