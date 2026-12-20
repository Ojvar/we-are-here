import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreatePayoutDto {
  @ApiProperty({ example: '250000' })
  @IsString()
  @Matches(/^[1-9][0-9]*$/)
  amountMinorUnits!: string;

  @ApiProperty({ example: 'IRR' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey!: string;
}
