import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { Client, ImportResult, User } from '@otc/contract';
import { AsOf, CsvBody, CurrentUser, Roles } from '../http/decorators.js';
import { ClientImportService } from './client-import.service.js';
import { ClientsService } from './clients.service.js';

@Controller('api/clients')
export class ClientsController {
  constructor(
    private readonly clients: ClientsService,
    private readonly imports: ClientImportService,
  ) {}

  @Get()
  list(@CurrentUser() user: User, @AsOf() now: Date): Promise<Client[]> {
    return this.clients.listFor(user, now);
  }

  @Roles('ADMIN')
  @Post('import')
  @HttpCode(200)
  import(@CsvBody() bytes: Buffer, @CurrentUser() user: User): Promise<ImportResult> {
    return this.imports.importFile(bytes, user);
  }
}
