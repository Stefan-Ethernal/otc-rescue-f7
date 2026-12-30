import { Module } from '@nestjs/common';
import { ClientImportService } from './client-import.service.js';
import { ClientsController } from './clients.controller.js';
import { ClientsService } from './clients.service.js';

@Module({ controllers: [ClientsController], providers: [ClientsService, ClientImportService] })
export class ClientsModule {}
