import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const SUPPORT_NOTE_TARGET_TYPES = ['USER', 'ORGANIZATION', 'BOOKING', 'COMPLAINT', 'TOUR'] as const;

export class CreateSupportNoteDto {
  @ApiProperty({ enum: SUPPORT_NOTE_TARGET_TYPES })
  @IsIn(SUPPORT_NOTE_TARGET_TYPES)
  targetType!: (typeof SUPPORT_NOTE_TARGET_TYPES)[number];

  @ApiProperty()
  @IsUUID()
  targetId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  body!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
