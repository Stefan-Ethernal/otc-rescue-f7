import { Controller, Get } from '@nestjs/common';
import type { Desk } from '@otc/contract';
import { DesksService } from './desks.service.js';

@Controller('api/desks')
export class DesksController {
  constructor(private readonly desks: DesksService) {}

  @Get()
  list(): Promise<Desk[]> {
    return this.desks.list();
  }
}
