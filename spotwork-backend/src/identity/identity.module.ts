import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { InvitationService } from './invitation.service.js';
import { MyDataService } from './my-data.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, InvitationService, MyDataService, PasswordService, SessionService],
  exports: [InvitationService, SessionService],
})
export class IdentityModule {}
