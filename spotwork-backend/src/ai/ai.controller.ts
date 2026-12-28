import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { AcceptProposalDto, AiConversationDto, AiConversationListDto, type AiLine, AiProposalDto, AiSettingsDto, AiStatusDto, AskAiDto, RenameAiConversationDto, UpdateAiSettingsDto } from './ai.dto.js';
import { AiService } from './ai.service.js';

/** Everyone's own conversations. It looks things up with the rights of whoever asks. */
@ApiTags('SpotWork AI')
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status(@Me() me: Principal): Promise<AiStatusDto> {
    return this.ai.status(me);
  }

  @Get('settings') @RequirePermission('integration.manage')
  settings(@Me() me: Principal): Promise<AiSettingsDto> {
    return this.ai.adminSettings(me);
  }

  @Patch('settings') @RequirePermission('integration.manage')
  update(@Me() me: Principal, @Body() dto: UpdateAiSettingsDto): Promise<AiSettingsDto> {
    return this.ai.updateSettings(me, dto);
  }

  @Get('conversations')
  conversations(@Me() me: Principal): Promise<AiConversationListDto> {
    return this.ai.conversations(me);
  }

  @Get('conversations/:id')
  conversation(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<AiConversationDto> {
    return this.ai.conversation(me, id);
  }

  @Patch('conversations/:id')
  rename(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RenameAiConversationDto): Promise<AiConversationDto> {
    return this.ai.rename(me, id, dto.title);
  }

  @Delete('conversations/:id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.ai.remove(me, id);
  }

  /** Answers while it writes: one JSON object on each line. Closing the connection stops it. */
  @Post('messages') @HttpCode(200)
  @ApiOkResponse({ description: 'Lines of JSON: start, step, text, done or error', content: { 'application/x-ndjson': { schema: { type: 'string' } } } })
  async ask(@Me() me: Principal, @Body() dto: AskAiDto, @Res() res: Response): Promise<void> {
    const begun = await this.ai.begin(me, dto);
    const stopped = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) stopped.abort();
    });
    // The second one asks proxies such as nginx not to hold the lines back.
    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no', 'Cache-Control': 'no-store' });
    res.flushHeaders();
    await this.ai.answer(me, begun, (line: AiLine) => void (res.writable && res.write(`${JSON.stringify(line)}\n`)), stopped.signal);
    res.end();
  }

  @Post('proposals/:id/accept') @HttpCode(200)
  accept(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AcceptProposalDto): Promise<AiProposalDto> {
    return this.ai.accept(me, id, dto.leaveOut);
  }

  @Post('proposals/:id/decline') @HttpCode(200)
  decline(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<AiProposalDto> {
    return this.ai.decline(me, id);
  }
}
