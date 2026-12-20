import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { TourMediaDto } from './tour-media.dto.js';
import { TourScheduleDto } from './tour-schedule.dto.js';
import { TourStopDto } from './tour-stop.dto.js';

export class CreateTourDto {
  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ description: 'Organization owner. Omit for a leader-owned tour.' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  slug?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(280)
  summary!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(8000)
  description!: string;

  @ApiProperty({ example: 'Asia/Tehran' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  timezone!: string;

  @ApiPropertyOptional({ enum: ['EASY', 'MODERATE', 'HARD', 'EXPERT'] })
  @IsOptional()
  @IsIn(['EASY', 'MODERATE', 'HARD', 'EXPERT'])
  difficulty?: 'EASY' | 'MODERATE' | 'HARD' | 'EXPERT';

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  durationMinutes!: number;

  @ApiProperty({ example: '0' })
  @IsString()
  @Matches(/^(0|[1-9][0-9]*)$/)
  priceMinorUnits!: string;

  @ApiProperty({ example: 'IRR' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  defaultCapacity!: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minParticipants?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  equipment?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rules?: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  meetingLatitude!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  meetingLongitude!: number;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(240)
  meetingAddress!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  meetingLabel?: string;

  @ApiPropertyOptional({ type: [TourStopDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TourStopDto)
  stops?: TourStopDto[];

  @ApiPropertyOptional({ type: [TourMediaDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => TourMediaDto)
  media?: TourMediaDto[];

  @ApiPropertyOptional({ type: [TourScheduleDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TourScheduleDto)
  schedules?: TourScheduleDto[];
}
