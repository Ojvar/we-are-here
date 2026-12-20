import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class CancelSubscriptionDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  atPeriodEnd?: boolean;
}
