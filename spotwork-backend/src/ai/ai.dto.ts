import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { OptionalNotNull, Trim } from '../organisation/organisation.dto.js';
import { AiProposalKind, AiProposalState } from '../generated/prisma/client.js';

/** READY: it can be asked. OFF: an administrator has not turned it on. NO_KEY: nobody has given SpotWork a key for it. */
export const AI_STATES = ['READY', 'OFF', 'NO_KEY'] as const;
export const ABOUT = ['TASK', 'PROJECT', 'CHANNEL', 'PAGE', 'NOTE'] as const;

export class AiStatusDto {
  @ApiProperty({ enum: AI_STATES, enumName: 'AiState' })
  state: (typeof AI_STATES)[number];
  /** Questions the caller can still ask today. */
  left: number;
  daily: number;
}

export class AiMadeDto {
  label: string;
  link: string;
}

export class AiProposalDto {
  id: string;
  @ApiProperty({ enum: AiProposalKind, enumName: 'AiProposalKind' })
  kind: AiProposalKind;
  @ApiProperty({ enum: AiProposalState, enumName: 'AiProposalState' })
  state: AiProposalState;
  /** What would be made. See src/ai/proposals.ts. */
  @ApiProperty({ type: 'object', additionalProperties: true })
  data: object;
  made: AiMadeDto[];
}

export class AiMessageDto {
  id: string;
  /** NOTICE is from SpotWork itself, such as that an answer was stopped. */
  @ApiProperty({ enum: ['PERSON', 'ASSISTANT', 'NOTICE'], enumName: 'AiAuthor' })
  author: 'PERSON' | 'ASSISTANT' | 'NOTICE';
  text: string;
  /** What it looked at on the way. */
  steps: string[];
  proposals: AiProposalDto[];
  createdAt: Date;
}

export class AiConversationSummaryDto {
  id: string;
  title: string;
  updatedAt: Date;
}
export class AiConversationListDto {
  items: AiConversationSummaryDto[];
  total: number;
}
export class AiConversationDto extends AiConversationSummaryDto {
  messages: AiMessageDto[];
}

export class AiAboutDto {
  @ApiProperty({ enum: ABOUT, enumName: 'AiAboutKind' })
  @IsIn(ABOUT)
  kind: (typeof ABOUT)[number];

  /** An id, or the reference of a task. */
  @Trim() @IsString() @Length(3, 60)
  id: string;
}

export class AskAiDto {
  /** Left out for a new conversation. */
  @IsOptional() @IsUUID()
  conversationId?: string;

  @Trim() @IsString() @Length(1, 8000)
  text: string;

  /** What the person was looking at when they asked. */
  @IsOptional() @ValidateNested() @Type(() => AiAboutDto)
  about?: AiAboutDto;
}

export class RenameAiConversationDto {
  @Trim() @IsString() @Length(1, 120)
  title: string;
}

export class AcceptProposalDto {
  /** Places in the list of what not to make. */
  @IsOptional() @IsArray() @ArrayMaxSize(25) @ArrayUnique() @IsInt({ each: true })
  leaveOut?: number[];
}

export class AiSettingsDto {
  @ApiProperty({ enum: AI_STATES, enumName: 'AiState' })
  state: (typeof AI_STATES)[number];
  enabled: boolean;
  dailyQuestions: number;
  model: string;
  /** The last 30 days, everyone together. */
  questions: number;
  people: number;
  inputTokens: number;
  outputTokens: number;
}
export class UpdateAiSettingsDto {
  @OptionalNotNull() @IsBoolean()
  enabled?: boolean;

  @OptionalNotNull() @IsInt() @Min(1) @Max(1000)
  dailyQuestions?: number;
}

/** One line of the answer as it is written. The route sends one after another, each ending in a line break. */
export type AiLine =
  | { type: 'start'; conversationId: string }
  | { type: 'step'; label: string }
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string };
