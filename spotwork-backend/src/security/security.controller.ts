import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Me, Principal, RequirePermission } from '../access/decorators.js';
import { CursorQuery } from '../common/pagination.dto.js';
import {
  ActiveSessionPageDto,
  AuditPageDto,
  AuditQuery,
  LoginAttemptPageDto,
  LoginAttemptQuery,
  SecuritySummaryDto,
} from './security.dto.js';
import { SecurityService } from './security.service.js';

@ApiTags('Security')
@Controller('security')
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  @Get('summary') @RequirePermission('security.read')
  summary(@Me() me: Principal): Promise<SecuritySummaryDto> {
    return this.security.summary(me);
  }

  @Get('login-attempts') @RequirePermission('security.read')
  loginAttempts(@Me() me: Principal, @Query() query: LoginAttemptQuery): Promise<LoginAttemptPageDto> {
    return this.security.loginAttempts(me, query);
  }

  @Get('sessions') @RequirePermission('security.read')
  sessions(@Me() me: Principal, @Query() query: CursorQuery): Promise<ActiveSessionPageDto> {
    return this.security.activeSessions(me, query);
  }
}

@ApiTags('Audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly security: SecurityService) {}

  @Get() @RequirePermission('audit.read')
  list(@Me() me: Principal, @Query() query: AuditQuery): Promise<AuditPageDto> {
    return this.security.auditLog(me, query);
  }
}
