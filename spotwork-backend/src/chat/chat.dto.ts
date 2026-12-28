import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PersonRefDto } from '../common/person.dto.js';
import { FileDto } from '../files/files.dto.js';
import { ChannelKind, ChannelRole } from '../generated/prisma/client.js';
import { NullableOptional, OptionalNotNull, Trim } from '../organisation/organisation.dto.js';

/** Any one emoji, with its skin tone and such. */
const EMOJI = new RegExp('^\\p{RGI_Emoji}$', 'v');

export class ChannelPersonDto extends PersonRefDto {
  @ApiProperty({ enum: ChannelRole, enumName: 'ChannelRole' })
  role: ChannelRole;
  /** Has SpotWork open now. Never stored or reported on. */
  online: boolean;
  /** Asked not to be disturbed until this time. */
  quietUntil: Date | null;
  /** The last message they have read. Null in channels, where nobody is told. */
  readSeq: number | null;
}

/** One line in the caller's list of conversations. */
export class ConversationDto {
  id: string;
  @ApiProperty({ enum: ChannelKind, enumName: 'ChannelKind' })
  kind: ChannelKind;
  /** The people's names for direct and group conversations. */
  name: string;
  isPrivate: boolean;
  /** Only its managers write in it. */
  announceOnly: boolean;
  archived: boolean;
  /** Everyone else, for direct and group conversations. Empty for channels. */
  others: PersonRefDto[];
  /** In a direct conversation, the other person has SpotWork open. */
  online: boolean;
  unread: number;
  /** Unread messages that name the caller. */
  mentions: number;
  muted: boolean;
  lastMessageAt: Date | null;
}

export class ConversationListDto {
  /** Latest first. */
  items: ConversationDto[];
  total: number;
}

export class ChannelDto extends ConversationDto {
  topic: string;
  organisationName: string | null;
  departmentName: string | null;
  projectId: string | null;
  projectName: string | null;
  /** People in the companies beneath can join too. */
  wide: boolean;
  peopleCount: number;
  /** In a channel that crosses companies, only its managers and those in the caller's directory. */
  people: ChannelPersonDto[];
  /** The caller's own place. Messages after it are new. */
  readSeq: number;
  lastSeq: number;
  /** The caller belongs to it. Public channels can be read without joining. */
  joined: boolean;
  canPost: boolean;
  canManage: boolean;
  /** Administrators of its place bring people in. */
  canAdd: boolean;
}

export class OpenChannelDto {
  id: string;
  name: string;
  topic: string;
  organisationName: string | null;
  departmentName: string | null;
  peopleCount: number;
}

export class OpenChannelListDto {
  items: OpenChannelDto[];
  total: number;
}

export class ReactionDto {
  emoji: string;
  /** Names, in the order they reacted. */
  people: string[];
  mine: boolean;
}

export class ForwardedDto {
  authorName: string;
  body: string;
}

export class MessageDto {
  id: string;
  /** Its place in the channel, counted from 1 without gaps. */
  seq: number;
  /** Chosen by whoever sent it, so that sending twice adds it once. */
  clientId: string;
  author: PersonRefDto | null;
  /** Empty once deleted. */
  body: string;
  mentions: PersonRefDto[];
  /** The message this replies to. */
  threadId: string | null;
  replyCount: number;
  lastReplyAt: Date | null;
  reactions: ReactionDto[];
  forwarded: ForwardedDto | null;
  files: FileDto[];
  createdAt: Date;
  editedAt: Date | null;
  deleted: boolean;
  pinned: boolean;
  saved: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export class MessageListDto {
  /** Oldest first. */
  items: MessageDto[];
  /** There are more in the direction asked for. */
  more: boolean;
}

export class FoundMessageDto {
  message: MessageDto;
  channelId: string;
  channelName: string;
}

export class FoundMessageListDto {
  /** Newest first. */
  items: FoundMessageDto[];
  total: number;
}

export class ChatSettingsDto {
  quietUntil: Date | null;
}

export class UpdateChatSettingsDto {
  /** Up to 24 hours ahead. Null ends it. */
  @NullableOptional() @IsInt() @Min(1) @Max(24 * 60)
  quietMinutes: number | null;
}

export class CreateChannelDto {
  @Trim() @IsString() @Length(2, 80)
  name: string;

  @IsOptional() @Trim() @IsString() @MaxLength(250)
  topic?: string;

  @IsBoolean()
  isPrivate: boolean;

  /** Where the caller works. Left out when a project is given. */
  @IsOptional() @IsUUID()
  organisationId?: string;

  /** Only for people of this department. */
  @NullableOptional() @IsUUID()
  departmentId?: string | null;

  /** For the people of a project, who join and leave with it. Needs its managers. */
  @NullableOptional() @IsUUID()
  projectId?: string | null;

  /** Open to the companies beneath as well. Needs channel.manage. */
  @IsOptional() @IsBoolean()
  wide?: boolean;

  /** Needs channel.manage. */
  @IsOptional() @IsBoolean()
  announceOnly?: boolean;
}

export class UpdateChannelDto {
  @OptionalNotNull() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @OptionalNotNull() @Trim() @IsString() @MaxLength(250)
  topic?: string;

  @OptionalNotNull() @IsBoolean()
  archived?: boolean;
}

export class StartConversationDto {
  /** One other person, or up to 14 for a group. The same people always share one conversation. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(14) @ArrayUnique() @IsUUID(undefined, { each: true })
  userIds: string[];
}

export class SetChannelMemberDto {
  @IsUUID()
  userId: string;

  @ApiProperty({ enum: ChannelRole, enumName: 'ChannelRole', required: false })
  @IsOptional() @IsEnum(ChannelRole)
  role?: ChannelRole;
}

export class MyChannelDto {
  @IsBoolean()
  muted: boolean;
}

export class ReadDto {
  /** Everything up to here has been read. Going back is ignored. */
  @IsInt() @Min(0)
  seq: number;
}

export class MessageQuery {
  /** Older ones than this place. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  before?: number;

  /** Newer ones than this place, which is how a browser catches up. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  after?: number;

  /** Replies to this message, instead of the channel itself. */
  @IsOptional() @IsUUID()
  threadId?: string;

  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  pinned?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit: number = 50;
}

export class SendMessageDto {
  /** A new random id for each message. Sending the same one again returns the first. */
  @IsUUID()
  clientId: string;

  /** May be empty when forwarding, or with files. */
  @Trim() @IsString() @MaxLength(8000)
  body: string;

  @NullableOptional() @IsUUID()
  threadId?: string | null;

  /** People named in the text as "@First Last". Anyone not in the text or the channel is left out. */
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true })
  mentionIds?: string[];

  /** Quotes a message the caller can read, from any channel. */
  @NullableOptional() @IsUUID()
  forwardId?: string | null;

  /** Uploaded with POST /files and not used yet. */
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID(undefined, { each: true })
  fileIds?: string[];
}

export class EditMessageDto {
  @Trim() @IsString() @Length(1, 8000)
  body: string;
}

export class ReactDto {
  /** One emoji. */
  @IsString() @MaxLength(32) @Matches(EMOJI)
  emoji: string;

  @IsBoolean()
  on: boolean;
}

export class FlagDto {
  @IsBoolean()
  on: boolean;
}

export class FindMessagesQuery {
  /** Words that all appear. Leave out for saved messages. */
  @IsOptional() @Trim() @IsString() @Length(2, 100)
  search?: string;

  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean()
  saved?: boolean;

  @IsOptional() @IsUUID()
  channelId?: string;
}
