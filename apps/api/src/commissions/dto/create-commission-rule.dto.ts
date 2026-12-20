import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateCommissionRuleDto {
  @ApiProperty({ example: 'default-tour' })
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  code!: string;

  @ApiProperty({ example: 1000, description: 'Commission in basis points. 1000 = 10%.' })
  @IsInt()
  @Min(0)
  @Max(10000)
  percentBps!: number;

  @ApiProperty({ example: '0' })
  @IsString()
  @Matches(/^(0|[1-9][0-9]*)$/)
  fixedFeeMinorUnits!: string;

  @ApiProperty({ example: 'IRR' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  effectiveFrom?: string;
}
