import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class PaymentCallbackDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  providerReference!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  providerTransactionId!: string;

  @ApiProperty({ example: '1990000' })
  @IsString()
  @Matches(/^[1-9][0-9]*$/)
  amountMinorUnits!: string;

  @ApiProperty({ example: 'IRR' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiProperty({ enum: ['SUCCEEDED', 'FAILED'] })
  @IsIn(['SUCCEEDED', 'FAILED'])
  status!: 'SUCCEEDED' | 'FAILED';

  @ApiProperty()
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  signature!: string;
}
