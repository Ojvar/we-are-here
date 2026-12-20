import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class RecordLeaderEarningDto {
  @ApiProperty()
  @IsUUID()
  leaderUserId!: string;

  @ApiProperty({ example: '500000' })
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

  @ApiPropertyOptional({
    description: 'Override hold window in seconds for sandbox settlement tests',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  holdSeconds?: number;
}
