import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal } from '../access/decorators.js';
import {
  AddDocumentsDto,
  AddedDocumentsDto,
  AddVersionDto,
  CreateFolderDto,
  FolderListDto,
  FolderRefDto,
  LibraryBinDto,
  LibraryContentsDto,
  LibraryContentsQuery,
  LibraryDocumentDetailDto,
  LibraryPlaceListDto,
  LibraryPlaceQuery,
  UpdateDocumentDto,
  UpdateFolderDto,
} from './library.dto.js';
import { LibraryService } from './library.service.js';

/** No @RequirePermission: files are opened by the people of their place, and the service decides for each. */
@ApiTags('Library')
@Controller('library')
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('places')
  places(@Me() me: Principal): Promise<LibraryPlaceListDto> {
    return this.library.places(me);
  }

  @Get('contents')
  contents(@Me() me: Principal, @Query() query: LibraryContentsQuery): Promise<LibraryContentsDto> {
    return this.library.contents(me, query);
  }

  @Get('bin')
  bin(@Me() me: Principal, @Query() query: LibraryPlaceQuery): Promise<LibraryBinDto> {
    return this.library.bin(me, query);
  }

  @Get('folders')
  folders(@Me() me: Principal, @Query() query: LibraryPlaceQuery): Promise<FolderListDto> {
    return this.library.folders(me, query);
  }

  @Post('folders')
  createFolder(@Me() me: Principal, @Body() dto: CreateFolderDto): Promise<FolderRefDto> {
    return this.library.createFolder(me, dto);
  }

  @Patch('folders/:id') @HttpCode(204)
  updateFolder(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFolderDto): Promise<void> {
    return this.library.updateFolder(me, id, dto);
  }

  /** Only an empty one. */
  @Delete('folders/:id') @HttpCode(204)
  removeFolder(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.library.removeFolder(me, id);
  }

  @Post('documents')
  add(@Me() me: Principal, @Body() dto: AddDocumentsDto): Promise<AddedDocumentsDto> {
    return this.library.add(me, dto);
  }

  @Get('documents/:id')
  document(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<LibraryDocumentDetailDto> {
    return this.library.document(me, id);
  }

  @Patch('documents/:id') @HttpCode(204)
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDocumentDto): Promise<void> {
    return this.library.update(me, id, dto);
  }

  /** Into the bin, for 30 days. */
  @Delete('documents/:id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.library.putAway(me, id, true);
  }

  @Post('documents/:id/restore') @HttpCode(204)
  restore(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.library.putAway(me, id, false);
  }

  @Delete('documents/:id/forever') @HttpCode(204)
  removeForever(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.library.removeForever(me, id);
  }

  @Post('documents/:id/versions') @HttpCode(204)
  addVersion(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddVersionDto): Promise<void> {
    return this.library.addVersion(me, id, dto);
  }

  /** Makes an earlier version the current one, as a new version. */
  @Post('documents/:id/versions/:number/restore') @HttpCode(204)
  bringBack(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('number', ParseIntPipe) number: number): Promise<void> {
    return this.library.bringBack(me, id, number);
  }
}
