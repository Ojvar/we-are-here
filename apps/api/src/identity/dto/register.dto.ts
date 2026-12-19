import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class RegisterDto {
  @ApiPropertyOptional({ example: 'traveler@example.com' })
  @ValidateIf((dto: RegisterDto) => dto.email !== undefined || dto.phoneE164 === undefined)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: '+989121234567' })
  @ValidateIf((dto: RegisterDto) => dto.phoneE164 !== undefined || dto.email === undefined)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'phoneE164 must be a valid E.164 number' })
  phoneE164?: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ example: 'Sara Nouri' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName!: string;

  @ApiPropertyOptional({ example: 'fa' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  locale?: string;

  @ApiPropertyOptional({ example: 'Asia/Tehran' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
