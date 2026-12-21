import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ChatAttachmentDto {
  @ApiProperty({ example: 'https://cdn.example.test/photo.jpg' })
  @IsUrl({ require_protocol: true, protocols: ['https'] })
  url!: string;

  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  mimeType!: string;

  @ApiProperty({ example: 2048 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @ApiProperty({ description: 'SHA-256 hex digest of the attachment bytes' })
  @IsString()
  @MinLength(64)
  @MaxLength(64)
  checksum!: string;
}

export class SendChatMessageDto {
  @ApiProperty({ description: 'Client-generated idempotency key for this message' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  clientMessageId!: string;

  @ApiPropertyOptional({ enum: ['TEXT', 'PRESET'] })
  @IsOptional()
  @IsIn(['TEXT', 'PRESET'])
  kind?: 'TEXT' | 'PRESET';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  @ApiPropertyOptional({ enum: ['ARRIVING_SOON', 'STOPPING_NOW', 'NEED_ASSISTANCE', 'ALL_CLEAR'] })
  @IsOptional()
  @IsIn(['ARRIVING_SOON', 'STOPPING_NOW', 'NEED_ASSISTANCE', 'ALL_CLEAR'])
  presetCode?: 'ARRIVING_SOON' | 'STOPPING_NOW' | 'NEED_ASSISTANCE' | 'ALL_CLEAR';

  @ApiPropertyOptional({ type: ChatAttachmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChatAttachmentDto)
  attachment?: ChatAttachmentDto;
}
