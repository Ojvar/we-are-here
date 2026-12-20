import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';

export class ListPaymentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: [
      'PENDING',
      'REQUIRES_ACTION',
      'SUCCEEDED',
      'FAILED',
      'CANCELED',
      'REFUNDED',
      'PARTIALLY_REFUNDED',
    ],
  })
  @IsOptional()
  @IsIn([
    'PENDING',
    'REQUIRES_ACTION',
    'SUCCEEDED',
    'FAILED',
    'CANCELED',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
  ])
  status?:
    | 'PENDING'
    | 'REQUIRES_ACTION'
    | 'SUCCEEDED'
    | 'FAILED'
    | 'CANCELED'
    | 'REFUNDED'
    | 'PARTIALLY_REFUNDED';
}
