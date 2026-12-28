import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import { PageQuery } from '../common/pagination.dto.js';
import { AddFilesDto } from '../files/files.dto.js';
import {
  AddWikiCommentDto,
  CreateWikiPageDto,
  CreateWikiSpaceDto,
  DeclineWikiPageDto,
  MoveWikiPageDto,
  PageTemplateListDto,
  PublishWikiPageDto,
  SaveWikiPageDto,
  UpdateWikiSpaceDto,
  WikiCommentPageDto,
  WikiHitPageDto,
  WikiPageDto,
  WikiPageQuery,
  WikiSearchQuery,
  WikiSpaceDetailDto,
  WikiSpacePageDto,
  WikiSpaceQuery,
  WikiVersionDetailDto,
  WikiVersionListDto,
  WikiWaitingDto,
} from './knowledge.dto.js';
import { KnowledgeService } from './knowledge.service.js';

/** No @RequirePermission: a space is read by the people of its place, and the service decides for each. */
@ApiTags('Knowledge')
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get('spaces')
  spaces(@Me() me: Principal, @Query() query: WikiSpaceQuery): Promise<WikiSpacePageDto> {
    return this.knowledge.spaces(me, query);
  }

  @Post('spaces')
  createSpace(@Me() me: Principal, @Body() dto: CreateWikiSpaceDto): Promise<WikiSpaceDetailDto> {
    return this.knowledge.createSpace(me, dto);
  }

  @Get('spaces/:id')
  space(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WikiSpaceDetailDto> {
    return this.knowledge.space(me, id);
  }

  @Patch('spaces/:id')
  updateSpace(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWikiSpaceDto): Promise<WikiSpaceDetailDto> {
    return this.knowledge.updateSpace(me, id, dto);
  }

  @Post('spaces/:id/pages')
  createPage(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateWikiPageDto): Promise<WikiPageDto> {
    return this.knowledge.createPage(me, id, dto);
  }

  @Get('search')
  search(@Me() me: Principal, @Query() query: WikiSearchQuery): Promise<WikiHitPageDto> {
    return this.knowledge.search(me, query);
  }

  @Get('waiting')
  waiting(@Me() me: Principal): Promise<WikiWaitingDto> {
    return this.knowledge.waiting(me);
  }

  @Get('templates')
  templates(): PageTemplateListDto {
    return this.knowledge.templates();
  }

  @Get('pages/:id')
  page(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() { draft }: WikiPageQuery): Promise<WikiPageDto> {
    return this.knowledge.page(me, id, draft === 'true');
  }

  @Patch('pages/:id')
  save(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveWikiPageDto): Promise<WikiPageDto> {
    return this.knowledge.save(me, id, dto);
  }

  /** Puts it aside, with the pages beneath it. */
  @Delete('pages/:id')
  archive(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WikiSpaceDetailDto> {
    return this.knowledge.archive(me, id);
  }

  @Post('pages/:id/restore') @HttpCode(200)
  restore(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WikiSpaceDetailDto> {
    return this.knowledge.restore(me, id);
  }

  @Post('pages/:id/move') @HttpCode(200)
  move(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveWikiPageDto): Promise<WikiSpaceDetailDto> {
    return this.knowledge.move(me, id, dto);
  }

  @Post('pages/:id/submit') @HttpCode(200)
  submit(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WikiPageDto> {
    return this.knowledge.submit(me, id);
  }

  @Post('pages/:id/publish') @HttpCode(200)
  publish(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PublishWikiPageDto): Promise<WikiPageDto> {
    return this.knowledge.publish(me, id, dto);
  }

  @Post('pages/:id/decline') @HttpCode(200)
  decline(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeclineWikiPageDto): Promise<WikiPageDto> {
    return this.knowledge.decline(me, id, dto);
  }

  @Get('pages/:id/versions')
  versions(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<WikiVersionListDto> {
    return this.knowledge.versions(me, id);
  }

  @Get('pages/:id/versions/:number')
  version(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('number', ParseIntPipe) number: number): Promise<WikiVersionDetailDto> {
    return this.knowledge.version(me, id, number);
  }

  @Post('pages/:id/versions/:number/restore') @HttpCode(200)
  bringBack(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('number', ParseIntPipe) number: number): Promise<WikiPageDto> {
    return this.knowledge.bringBack(me, id, number);
  }

  @Get('pages/:id/comments')
  comments(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() query: PageQuery): Promise<WikiCommentPageDto> {
    return this.knowledge.comments(me, id, query);
  }

  @Post('pages/:id/comments')
  comment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddWikiCommentDto): Promise<WikiCommentPageDto> {
    return this.knowledge.comment(me, id, dto.body);
  }

  @Delete('pages/:id/comments/:commentId') @HttpCode(204)
  removeComment(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) commentId: string): Promise<void> {
    return this.knowledge.removeComment(me, id, commentId);
  }

  @Post('pages/:id/files')
  addFiles(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddFilesDto): Promise<WikiPageDto> {
    return this.knowledge.addFiles(me, id, dto.fileIds);
  }

  @Delete('pages/:id/files/:fileId') @HttpCode(204)
  removeFile(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string): Promise<void> {
    return this.knowledge.removeFile(me, id, fileId);
  }
}
