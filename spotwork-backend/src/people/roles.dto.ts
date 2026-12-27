import { ArrayMaxSize, ArrayUnique, IsIn, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { PERMISSION_KEYS } from '../access/catalog.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class PermissionDto {
  key: string;
  category: string;
  description: string;
  privileged: boolean;
}

export class RoleDto {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  /** Owner of a custom role; null for system roles. */
  organisationId: string | null;
  organisationName: string | null;
  permissions: string[];
  /** People holding it in places the caller may see. */
  holderCount: number;
  canManage: boolean;
}

export class CreateRoleDto {
  @IsUUID()
  organisationId: string;

  @Trim() @IsString() @Length(2, 80)
  name: string;

  @Trim() @IsString() @MaxLength(300)
  description: string;

  @IsIn(PERMISSION_KEYS, { each: true }) @ArrayUnique() @ArrayMaxSize(200)
  permissions: string[];
}

export class UpdateRoleDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(300)
  description?: string;

  @OptionalNotNull() @IsIn(PERMISSION_KEYS, { each: true }) @ArrayUnique() @ArrayMaxSize(200)
  permissions?: string[];
}
