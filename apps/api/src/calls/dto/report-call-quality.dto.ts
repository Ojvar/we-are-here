import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class ReportCallQualityDto {
  @ApiProperty({ enum: ['QUALITY_DEGRADED', 'RECONNECTING', 'ICE_FAILED', 'DISCONNECTED'] })
  @IsIn(['QUALITY_DEGRADED', 'RECONNECTING', 'ICE_FAILED', 'DISCONNECTED'])
  type!: 'QUALITY_DEGRADED' | 'RECONNECTING' | 'ICE_FAILED' | 'DISCONNECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  packetLossPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  rttMs?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  jitterMs?: number;
}
