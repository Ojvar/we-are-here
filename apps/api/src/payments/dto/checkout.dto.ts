import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CheckoutDto {
  @ApiProperty()
  @IsUUID()
  subscriptionId!: string;

  @ApiProperty({ enum: ['MOCK_IR', 'MOCK_INTL'] })
  @IsIn(['MOCK_IR', 'MOCK_INTL'])
  providerCode!: 'MOCK_IR' | 'MOCK_INTL';

  @ApiProperty({ example: 'checkout-leader-1' })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey!: string;

  @ApiPropertyOptional({ description: 'Target plan for a paid upgrade' })
  @IsOptional()
  @IsUUID()
  targetPlanId?: string;
}
