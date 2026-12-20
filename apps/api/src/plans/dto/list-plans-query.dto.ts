import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';

export class ListPlansQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['TOUR_LEADER', 'ORGANIZATION', 'BOTH'] })
  @IsOptional()
  @IsIn(['TOUR_LEADER', 'ORGANIZATION', 'BOTH'])
  audience?: 'TOUR_LEADER' | 'ORGANIZATION' | 'BOTH';
}
