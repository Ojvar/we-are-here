import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class InitiateMediaUploadDto {
  @ApiProperty({ example: 'image/jpeg' })
  @IsString()
  mimeType!: string;

  @ApiProperty({ example: 2048 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @ApiProperty({ description: 'SHA-256 hex digest of the object bytes' })
  @IsString()
  @MinLength(64)
  @MaxLength(64)
  checksumSha256!: string;

  @ApiPropertyOptional({ enum: ['USER', 'GROUP', 'ORGANIZATION'] })
  @IsOptional()
  @IsIn(['USER', 'GROUP', 'ORGANIZATION'])
  scope?: 'USER' | 'GROUP' | 'ORGANIZATION';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tourGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({ enum: ['PRIVATE', 'GROUP'] })
  @IsOptional()
  @IsIn(['PRIVATE', 'GROUP'])
  visibility?: 'PRIVATE' | 'GROUP';
}
