import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsString, Length, MaxLength } from 'class-validator';
import { ClientApp } from '../generated/prisma/client.js';

export const NormaliseEmail = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class ClientDto {
  @ApiProperty({ enum: ClientApp, enumName: 'ClientApp' })
  @IsEnum(ClientApp)
  client: ClientApp;
}

export class LoginDto extends ClientDto {
  @NormaliseEmail() @IsEmail() @MaxLength(254)
  email: string;

  @IsString() @Length(1, 128)
  password: string;
}

export class MfaVerifyDto {
  @IsString() @MaxLength(1000)
  challengeToken: string;

  /** Six digits from an authenticator app, or a recovery code. */
  @IsString() @Length(6, 24)
  code: string;
}

export class ForgotPasswordDto {
  @NormaliseEmail() @IsEmail() @MaxLength(254)
  email: string;
}

export class TokenDto {
  @IsString() @Length(20, 100)
  token: string;
}

export class SetPasswordDto extends TokenDto {
  @IsString() @Length(12, 128)
  password: string;
}

export class ChangePasswordDto {
  @IsString() @Length(1, 128)
  currentPassword: string;

  @IsString() @Length(12, 128)
  newPassword: string;
}

export class ConfirmPasswordDto {
  @IsString() @Length(1, 128)
  password: string;
}

export class MfaCodeDto {
  @IsString() @Length(6, 24)
  code: string;
}

export class MfaDisableDto extends ConfirmPasswordDto {
  @IsString() @Length(6, 24)
  code: string;
}

export class LoginResultDto {
  @ApiProperty({ enum: ['authenticated', 'mfa_required'] })
  status: 'authenticated' | 'mfa_required';
  accessToken?: string;
  /** Lifetime of the access token, in seconds. */
  expiresIn?: number;
  challengeToken?: string;
}

export class AccessTokenDto {
  accessToken: string;
  expiresIn: number;
}

export class MfaSetupDto {
  secret: string;
  /** PNG data URL. */
  qrCode: string;
}

export class RecoveryCodesDto {
  recoveryCodes: string[];
}

export class InvitationDto {
  email: string;
  firstName: string;
}

export class RefDto {
  id: string;
  name: string;
}

export class OrganisationRefDto extends RefDto {
  colour: string;
}

export class MembershipDto {
  id: string;
  isPrimary: boolean;
  organisation: OrganisationRefDto;
  department: RefDto | null;
  team: RefDto | null;
}

export class MeDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  staffNumber: string;
  phone: string | null;
  timezone: string;
  memberships: MembershipDto[];
  /** Usable permissions in any scope. For navigation; the API enforces the real scope. */
  permissions: string[];
  mfaEnabled: boolean;
  /** Some permissions are withheld until this session passes MFA. */
  mfaSetupRequired: boolean;
}

export class SessionDto {
  id: string;
  @ApiProperty({ enum: ClientApp, enumName: 'ClientApp' })
  client: ClientApp;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  /** Last time the session was refreshed. */
  rotatedAt: Date;
  current: boolean;
}
