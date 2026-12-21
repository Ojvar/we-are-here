import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';

const MEMORY_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN'] as const;

export class ListAdminMemoriesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: MEMORY_STATUSES })
  @IsOptional()
  @IsIn(MEMORY_STATUSES)
  status?: (typeof MEMORY_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
