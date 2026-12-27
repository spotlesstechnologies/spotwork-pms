import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNumber, IsString, Length, Max, Min } from 'class-validator';
import { IsDay } from '../common/company-day.js';
import { PersonRefDto } from '../common/person.dto.js';
import { CostCategory, Currency } from '../generated/prisma/client.js';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

/** Small enough that a JavaScript number holds every kobo exactly. */
const MAX_AMOUNT = 999_999_999_999.99;

export class CategorySpendDto {
  @ApiProperty({ enum: CostCategory, enumName: 'CostCategory' })
  category: CostCategory;
  amount: number;
}

/** Everything is null or empty until a budget is set. */
export class BudgetDto {
  @ApiProperty({ enum: Currency, enumName: 'Currency', nullable: true })
  currency: Currency | null;
  amount: number | null;
  spent: number;
  /** Below zero once overspent. */
  remaining: number | null;
  costCount: number;
  /** Largest first. */
  byCategory: CategorySpendDto[];
}

export class SetBudgetDto {
  /** Fixed once a cost is recorded. */
  @ApiProperty({ enum: Currency, enumName: 'Currency' })
  @IsEnum(Currency)
  currency: Currency;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(MAX_AMOUNT)
  amount: number;
}

export class CostDto {
  id: string;
  @ApiProperty({ enum: CostCategory, enumName: 'CostCategory' })
  category: CostCategory;
  description: string;
  amount: number;
  spentOn: Date;
  recordedBy: PersonRefDto | null;
}

export class CostPageDto {
  items: CostDto[];
  total: number;
  page: number;
  pageSize: number;
}

export class CreateCostDto {
  @ApiProperty({ enum: CostCategory, enumName: 'CostCategory' })
  @IsEnum(CostCategory)
  category: CostCategory;

  @Trim() @IsString() @Length(2, 200)
  description: string;

  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(MAX_AMOUNT)
  amount: number;

  /** Today or earlier. */
  @IsDay()
  spentOn: string;
}

export class UpdateCostDto {
  @ApiProperty({ enum: CostCategory, enumName: 'CostCategory', required: false })
  @OptionalNotNull() @IsEnum(CostCategory)
  category?: CostCategory;

  @OptionalNotNull() @Trim() @IsString() @Length(2, 200)
  description?: string;

  @OptionalNotNull() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(MAX_AMOUNT)
  amount?: number;

  /** Today or earlier. */
  @OptionalNotNull() @IsDay()
  spentOn?: string;
}
