import { Global, Module } from '@nestjs/common';
import { readConfig } from '../config.js';
import { createDb } from './db.js';
import { DbService } from './db.service.js';

function createDbService(): DbService {
  const { databaseUrl, dbPoolMax } = readConfig(process.env);
  return new DbService(createDb(databaseUrl, dbPoolMax));
}

@Global()
@Module({
  providers: [{ provide: DbService, useFactory: createDbService }],
  exports: [DbService],
})
export class DbModule {}
