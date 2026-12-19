import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class LoginDto {
  @ApiPropertyOptional({ example: 'traveler@example.com' })
  @ValidateIf((dto: LoginDto) => dto.email !== undefined || dto.phoneE164 === undefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+989121234567' })
  @ValidateIf((dto: LoginDto) => dto.phoneE164 !== undefined || dto.email === undefined)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'phoneE164 must be a valid E.164 number' })
  phoneE164?: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;
}
