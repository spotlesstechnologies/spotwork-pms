import { IsBoolean, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

export class CreateEpicDto {
  @Trim() @IsString() @Length(2, 120)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;
}

export class UpdateEpicDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 120)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(2000)
  description?: string;

  @OptionalNotNull() @IsBoolean()
  completed?: boolean;
}

export class CreateReleaseDto {
  /** Such as "2.4" or "January update". */
  @Trim() @IsString() @Length(1, 60)
  name: string;

  /** What changes for the people who use it. */
  @IsOptional() @Trim() @IsString() @MaxLength(10_000)
  notes?: string;

  @NullableOptional() @IsDay()
  targetDate?: string | null;
}

/** Only the notes can change once it is out. */
export class UpdateReleaseDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 60)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(10_000)
  notes?: string;

  @NullableOptional() @IsDay()
  targetDate?: string | null;
}

export class PublishReleaseDto {
  /** Where open tasks go: a release that is not out yet. Omit to leave them without one. */
  @NullableOptional() @IsUUID()
  moveToReleaseId?: string | null;
}
