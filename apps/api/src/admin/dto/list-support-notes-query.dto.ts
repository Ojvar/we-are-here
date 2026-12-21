import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';

const SUPPORT_NOTE_TARGET_TYPES = ['USER', 'ORGANIZATION', 'BOOKING', 'COMPLAINT', 'TOUR'] as const;

export class ListSupportNotesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: SUPPORT_NOTE_TARGET_TYPES })
  @IsOptional()
  @IsIn(SUPPORT_NOTE_TARGET_TYPES)
  targetType?: (typeof SUPPORT_NOTE_TARGET_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  targetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
