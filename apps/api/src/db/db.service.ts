import type { OnApplicationShutdown } from '@nestjs/common';
import type { Db } from './db.js';

/** The database of the application. It connects with the first query. */
export class DbService implements OnApplicationShutdown {
  constructor(readonly db: Db) {}

  /** Runs after the server has answered its last request. */
  async onApplicationShutdown(): Promise<void> {
    await this.db.close();
  }
}
