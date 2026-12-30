import { Controller, Get } from '@nestjs/common';
import { Public } from '../http/decorators.js';

@Public()
@Controller('api/health')
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
