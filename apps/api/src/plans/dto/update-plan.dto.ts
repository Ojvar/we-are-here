import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdatePlanDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: ['TOUR_LEADER', 'ORGANIZATION', 'BOTH'] })
  @IsOptional()
  @IsIn(['TOUR_LEADER', 'ORGANIZATION', 'BOTH'])
  audience?: 'TOUR_LEADER' | 'ORGANIZATION' | 'BOTH';

  @ApiPropertyOptional({ example: '1990000' })
  @IsOptional()
  @IsString()
  @Matches(/^(0|[1-9][0-9]*)$/)
  priceMinorUnits?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'ACTIVE', 'ARCHIVED'])
  status?: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
