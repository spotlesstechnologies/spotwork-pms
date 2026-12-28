import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, ValidateNested } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PersonRefDto } from '../common/person.dto.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { type Dimension, DIMENSIONS, METRIC_KEYS, type MetricKey, type Unit, UNITS } from './metrics.js';
import { type Period, PERIODS } from './periods.js';

export class MetricDto {
  @ApiProperty({ enum: METRIC_KEYS, enumName: 'MetricKey' })
  key: MetricKey;
  name: string;
  /** Exactly how it is worked out. */
  about: string;
  @ApiProperty({ enum: UNITS, enumName: 'MetricUnit' })
  unit: Unit;
  /** What it can be divided by. */
  @ApiProperty({ enum: DIMENSIONS, enumName: 'ReportDimension', isArray: true })
  by: Dimension[];
}

export class MetricListDto {
  /** Those the caller may see somewhere. */
  items: MetricDto[];
  total: number;
}

export class ReportSettingsDto {
  @ApiProperty({ enum: METRIC_KEYS, enumName: 'MetricKey', isArray: true })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(6) @ArrayUnique() @IsIn(METRIC_KEYS, { each: true })
  metrics: MetricKey[];

  /** One row for each of these. */
  @ApiProperty({ enum: DIMENSIONS, enumName: 'ReportDimension' })
  @IsIn(DIMENSIONS)
  by: Dimension;

  @ApiProperty({ enum: PERIODS, enumName: 'ReportPeriod' })
  @IsIn(PERIODS)
  period: Period;

  /** For CUSTOM only. */
  @NullableOptional() @IsDay()
  from?: string | null;

  @NullableOptional() @IsDay()
  to?: string | null;

  /** With everything beneath it. */
  @NullableOptional() @IsUUID()
  organisationId?: string | null;

  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  /** Only for figures that can be divided by project. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;

  @NullableOptional() @IsUUID()
  personId?: string | null;
}

export class ReportRowDto {
  /** The first day of a week or month, or an id. Empty for whatever belongs to none. */
  key: string;
  label: string;
  /** In the order of the columns. Null when there is nothing to work it out from. */
  @ApiProperty({ type: 'array', items: { type: 'number', nullable: true } })
  values: (number | null)[];
}

export class ReportResultDto {
  from: Date;
  to: Date;
  @ApiProperty({ enum: DIMENSIONS, enumName: 'ReportDimension' })
  by: Dimension;
  columns: MetricDto[];
  /** At most 500. */
  rows: ReportRowDto[];
  /** Worked out over everything, not from the rows: shares and middle values do not add up. */
  @ApiProperty({ type: 'array', items: { type: 'number', nullable: true } })
  totals: (number | null)[];
  truncated: boolean;
}

export const EXPORT_FORMATS = ['CSV', 'XLSX', 'PDF'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export class ExportReportDto {
  @ApiProperty({ enum: EXPORT_FORMATS, enumName: 'ExportFormat' })
  @IsIn(EXPORT_FORMATS)
  format: ExportFormat;

  @Trim() @IsString() @Length(1, 120)
  title: string;

  @ValidateNested() @Type(() => ReportSettingsDto)
  settings: ReportSettingsDto;
}

export class SavedReportDto {
  id: string;
  name: string;
  settings: ReportSettingsDto;
  /** Others who build reports can open it. They see only what they may see themselves. */
  shared: boolean;
  owner: PersonRefDto | null;
  canEdit: boolean;
}

export class SavedReportListDto {
  items: SavedReportDto[];
  total: number;
}

export class SaveReportDto {
  @Trim() @IsString() @Length(1, 120)
  name: string;

  @ValidateNested() @Type(() => ReportSettingsDto)
  settings: ReportSettingsDto;

  @IsBoolean()
  shared: boolean;
}

export class UpdateReportDto {
  @OptionalNotNull() @Trim() @IsString() @Length(1, 120)
  name?: string;

  @OptionalNotNull() @ValidateNested() @Type(() => ReportSettingsDto)
  settings?: ReportSettingsDto;

  @OptionalNotNull() @IsBoolean()
  shared?: boolean;
}

export class ForecastQuery {
  @IsOptional() @IsUUID()
  organisationId?: string;
}

export class ForecastDto {
  projectId: string;
  key: string;
  name: string;
  dueDate: Date | null;
  openTasks: number;
  /** In a middle week of the last eight. */
  finishedPerWeek: number;
  /** Added in a middle week. More than is finished means the end moves away. */
  addedPerWeek: number;
  /** When the open tasks would be finished at the pace of the better weeks, and of the poorer ones. Null when the pace gives no answer. */
  earliest: Date | null;
  latest: Date | null;
  /** Fewer than three of the last eight weeks saw anything finished. */
  tooLittleHistory: boolean;
}

export class ForecastListDto {
  /** Open projects with open tasks, the latest first. */
  items: ForecastDto[];
  total: number;
}
