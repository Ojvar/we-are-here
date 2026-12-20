import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../identity/decorators/public.decorator.js';
import { GeocodeQueryDto, ReverseGeocodeQueryDto } from './dto/geocode-query.dto.js';
import { MapsService } from './maps.service.js';

@ApiTags('maps')
@Controller('maps')
export class MapsController {
  constructor(private readonly maps: MapsService) {}

  @Public()
  @Get('geocode')
  @ApiOperation({ summary: 'Geocode a place name through the bound sandbox map adapter' })
  geocode(@Query() query: GeocodeQueryDto) {
    return this.maps.geocode(query);
  }

  @Public()
  @Get('reverse-geocode')
  @ApiOperation({ summary: 'Reverse geocode validated coordinates through the sandbox adapter' })
  reverseGeocode(@Query() query: ReverseGeocodeQueryDto) {
    return this.maps.reverseGeocode(query);
  }
}
