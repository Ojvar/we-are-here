import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CheckoutBookingDto {
  @ApiProperty({ enum: ['MOCK_IR', 'MOCK_INTL'] })
  @IsIn(['MOCK_IR', 'MOCK_INTL'])
  providerCode!: 'MOCK_IR' | 'MOCK_INTL';

  @ApiProperty({ example: 'checkout-booking-1' })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey!: string;
}
