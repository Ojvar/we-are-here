import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class CreateSubscriptionDto {
  @ApiProperty()
  @IsUUID()
  planId!: string;

  @ApiProperty({ enum: ['TOUR_LEADER', 'ORGANIZATION'] })
  @IsIn(['TOUR_LEADER', 'ORGANIZATION'])
  subscriberType!: 'TOUR_LEADER' | 'ORGANIZATION';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;
}
