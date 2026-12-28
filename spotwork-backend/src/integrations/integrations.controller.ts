import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Me, Principal, Public, RequirePermission } from '../access/decorators.js';
import { CursorQuery } from '../common/pagination.dto.js';
import { ApiKeysService } from './api-keys.service.js';
import { CalendarFeedService } from './calendar-feed.service.js';
import { CodeService } from './code.service.js';
import { ApiKeyListDto, ApiKeyQuery, CalendarFeedCountDto, CalendarFeedDto, CodeConnectionDto, CodeConnectionListDto, CodeLinkListDto, CodeSecretDto, CreateApiKeyDto, CreateCodeConnectionDto, NewApiKeyDto, NewCalendarFeedDto, RepositoryQuery, RenewSecretDto } from './personal.dto.js';
import { CreateWebhookDto, UpdateWebhookDto, WebhookDeliveryPageDto, WebhookDto, WebhookListDto, WebhookSecretDto } from './webhooks.dto.js';
import { WebhooksService } from './webhooks.service.js';

/** Messages about work, sent to an address outside. */
@ApiTags('Integrations')
@Controller('integrations/webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get() @RequirePermission('integration.manage')
  list(@Me() me: Principal): Promise<WebhookListDto> {
    return this.webhooks.list(me);
  }

  @Post() @RequirePermission('integration.manage')
  create(@Me() me: Principal, @Body() dto: CreateWebhookDto): Promise<WebhookDto> {
    return this.webhooks.create(me, dto);
  }

  @Patch(':id') @RequirePermission('integration.manage')
  update(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWebhookDto): Promise<WebhookDto> {
    return this.webhooks.update(me, id, dto);
  }

  @Delete(':id') @HttpCode(204) @RequirePermission('integration.manage')
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.webhooks.remove(me, id);
  }

  /** A POST, because each look is recorded and may make a new one. */
  @Post(':id/secret') @HttpCode(200) @RequirePermission('integration.manage')
  secret(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RenewSecretDto): Promise<WebhookSecretDto> {
    return this.webhooks.secret(me, id, dto.renew);
  }

  @Post(':id/test') @HttpCode(204) @RequirePermission('integration.manage')
  test(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.webhooks.test(me, id);
  }

  @Get(':id/deliveries') @RequirePermission('integration.manage')
  deliveries(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Query() query: CursorQuery): Promise<WebhookDeliveryPageDto> {
    return this.webhooks.deliveries(me, id, query);
  }

  @Post(':id/deliveries/:deliveryId/again') @HttpCode(204) @RequirePermission('integration.manage')
  again(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Param('deliveryId', ParseUUIDPipe) deliveryId: string): Promise<void> {
    return this.webhooks.again(me, id, deliveryId);
  }
}

/** Keys for programs, made by each person for themselves. A key cannot reach these routes, so it cannot make another. */
@ApiTags('Integrations')
@Controller('integrations/keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  list(@Me() me: Principal, @Query() query: ApiKeyQuery): Promise<ApiKeyListDto> {
    return this.keys.list(me, query.view);
  }

  @Post()
  create(@Me() me: Principal, @Body() dto: CreateApiKeyDto): Promise<NewApiKeyDto> {
    return this.keys.create(me, dto);
  }

  @Delete(':id') @HttpCode(204)
  revoke(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.keys.revoke(me, id);
  }
}

@ApiTags('Integrations')
@Controller('integrations/calendar')
export class CalendarFeedController {
  constructor(private readonly feed: CalendarFeedService) {}

  @Get()
  status(@Me() me: Principal): Promise<CalendarFeedDto> {
    return this.feed.status(me);
  }

  @Get('count') @RequirePermission('integration.manage')
  count(@Me() me: Principal): Promise<CalendarFeedCountDto> {
    return this.feed.count(me);
  }

  @Post()
  renew(@Me() me: Principal): Promise<NewCalendarFeedDto> {
    return this.feed.renew(me);
  }

  @Delete() @HttpCode(204)
  remove(@Me() me: Principal): Promise<void> {
    return this.feed.remove(me);
  }

  /** Read by other calendars, which cannot sign in. The address itself is the secret. */
  @Get(':file') @Public() @ApiExcludeEndpoint()
  @Header('Content-Type', 'text/calendar; charset=utf-8') @Header('Cache-Control', 'private, no-store')
  read(@Param('file') file: string): Promise<string> {
    return this.feed.read(file);
  }
}

/** Repositories of a project. Members see them, and whoever manages the project decides. */
@ApiTags('Integrations')
@Controller('integrations')
export class CodeController {
  constructor(private readonly code: CodeService) {}

  @Get('repositories')
  list(@Me() me: Principal, @Query() query: RepositoryQuery): Promise<CodeConnectionListDto> {
    return this.code.list(me, query.projectId);
  }

  @Get('repositories/all') @RequirePermission('integration.manage')
  all(@Me() me: Principal): Promise<CodeConnectionListDto> {
    return this.code.all(me);
  }

  @Post('repositories')
  create(@Me() me: Principal, @Body() dto: CreateCodeConnectionDto): Promise<CodeConnectionDto> {
    return this.code.create(me, dto);
  }

  @Post('repositories/:id/secret') @HttpCode(200)
  secret(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RenewSecretDto): Promise<CodeSecretDto> {
    return this.code.secret(me, id, dto.renew);
  }

  @Delete('repositories/:id') @HttpCode(204)
  remove(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.code.remove(me, id);
  }

  /** Commits and pull requests that name the task. */
  @Get('tasks/:id/code')
  ofTask(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<CodeLinkListDto> {
    return this.code.ofTask(me, id);
  }

  /** Called by GitHub and GitLab. The body stays as it was sent, because its signature is over those bytes; see app.setup.ts. */
  @Post('code/:id') @Public() @HttpCode(204) @ApiExcludeEndpoint()
  receive(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.code.receive(id, Buffer.isBuffer(req.body) ? req.body : undefined, req.headers);
  }
}
