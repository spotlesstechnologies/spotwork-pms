import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { AuditController, SecurityController } from './security.controller.js';
import { SecurityService } from './security.service.js';

@Module({
  imports: [IdentityModule],
  controllers: [SecurityController, AuditController],
  providers: [SecurityService],
})
export class SecurityModule {}
