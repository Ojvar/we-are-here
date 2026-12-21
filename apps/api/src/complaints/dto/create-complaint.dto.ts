import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateComplaintDto {
  @ApiProperty({
    enum: ['TOUR', 'TOUR_GROUP', 'LEADER', 'ORGANIZATION', 'MEMORY', 'COMMENT', 'REVIEW'],
  })
  @IsIn(['TOUR', 'TOUR_GROUP', 'LEADER', 'ORGANIZATION', 'MEMORY', 'COMMENT', 'REVIEW'])
  targetType!: 'TOUR' | 'TOUR_GROUP' | 'LEADER' | 'ORGANIZATION' | 'MEMORY' | 'COMMENT' | 'REVIEW';

  @ApiProperty()
  @IsUUID()
  targetId!: string;

  @ApiProperty({ enum: ['SAFETY', 'HARASSMENT', 'FRAUD', 'CONTENT', 'PRIVACY', 'OTHER'] })
  @IsIn(['SAFETY', 'HARASSMENT', 'FRAUD', 'CONTENT', 'PRIVACY', 'OTHER'])
  category!: 'SAFETY' | 'HARASSMENT' | 'FRAUD' | 'CONTENT' | 'PRIVACY' | 'OTHER';

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(4000)
  description!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  evidenceMediaIds?: string[];
}
