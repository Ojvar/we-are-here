import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class GeocodeQueryDto {
  @ApiProperty({ example: 'Azadi Tower' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  query!: string;

  @ApiPropertyOptional({ enum: ['IR', 'INTL'], default: 'IR' })
  @IsOptional()
  @IsIn(['IR', 'INTL'])
  market?: 'IR' | 'INTL';
}

export class ReverseGeocodeQueryDto {
  @ApiProperty({ example: 35.6892 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 51.389 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ enum: ['IR', 'INTL'], default: 'IR' })
  @IsOptional()
  @IsIn(['IR', 'INTL'])
  market?: 'IR' | 'INTL';
}
