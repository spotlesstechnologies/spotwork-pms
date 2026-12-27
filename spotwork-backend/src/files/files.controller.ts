import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Me, Principal } from '../access/decorators.js';
import { AppError } from '../common/errors.js';
import { DocumentPageDto, DocumentQuery, FileDto, FileLimitsDto, UploadQuery } from './files.dto.js';
import { FilesService } from './files.service.js';

const BINARY = 'application/octet-stream';

/** Takes in what is left of a refused file, up to a point. Many senders see the answer only after sending it all. */
const takeIn = (req: Request, most: number) =>
  new Promise<void>((done) => {
    if (req.readableEnded || req.destroyed) return done();
    let size = 0;
    req.on('data', (piece: Buffer) => {
      size += piece.length;
      if (size > most) done();
    });
    req.once('end', done).once('close', done).once('error', () => done());
  });

@ApiTags('Files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** Every file in use that the caller could open where it is. Voice notes are left out. */
  @Get()
  list(@Me() me: Principal, @Query() query: DocumentQuery): Promise<DocumentPageDto> {
    return this.files.list(me, query);
  }

  @Get('limits')
  limits(): FileLimitsDto {
    return { maxBytes: this.files.maxBytes };
  }

  /** The body is the file itself. Then add its id to a task, report or message, within a day. */
  @Post()
  @ApiConsumes(BINARY)
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  async upload(@Me() me: Principal, @Query() query: UploadQuery, @Req() req: Request): Promise<FileDto> {
    if (!req.is(BINARY)) throw new AppError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'NOT_A_FILE', `Send the file itself, as ${BINARY}.`);
    try {
      return await this.files.upload(me, query, req, Number(req.headers['content-length'] ?? 0));
    } catch (error) {
      await takeIn(req, this.files.maxBytes);
      throw error;
    }
  }

  /** Always as a download: opened by itself in a browser, it can do nothing. */
  @Get(':id/content')
  @ApiOkResponse({ content: { [BINARY]: { schema: { type: 'string', format: 'binary' } } } })
  async content(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { file, body } = await this.files.open(me, id);
    res.set({ 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    return new StreamableFile(body, { type: file.mime, length: file.size, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` });
  }
}
