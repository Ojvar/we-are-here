import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';

export class TourMediaDto {
  @ApiProperty({ enum: ['COVER', 'GALLERY', 'ROUTE'] })
  @IsIn(['COVER', 'GALLERY', 'ROUTE'])
  kind!: 'COVER' | 'GALLERY' | 'ROUTE';

  @ApiProperty({ example: 'https://cdn.example.invalid/tours/cover.jpg' })
  @IsString()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  url!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  contentType?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
