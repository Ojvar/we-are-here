import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpsertPlanFeatureDto {
  @ApiProperty({ example: 'max_active_tours' })
  @IsString()
  @Matches(/^[a-z][a-z0-9_]*$/)
  @MaxLength(80)
  featureKey!: string;

  @ApiProperty({ enum: ['BOOLEAN', 'INTEGER', 'STRING'] })
  @IsIn(['BOOLEAN', 'INTEGER', 'STRING'])
  valueType!: 'BOOLEAN' | 'INTEGER' | 'STRING';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  booleanValue?: boolean;

  @ApiPropertyOptional({ example: '12' })
  @IsOptional()
  @IsString()
  @Matches(/^(0|[1-9][0-9]*)$/)
  integerValue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  stringValue?: string;
}
