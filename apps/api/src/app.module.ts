import { Module } from '@nestjs/common';
import { CasesModule } from './cases/cases.module.js';
import { ClientsModule } from './clients/clients.module.js';
import { DbModule } from './db/db.module.js';
import { DesksModule } from './desks/desks.module.js';
import { HealthController } from './health/health.controller.js';
import { HttpModule } from './http/http.module.js';
import { SessionModule } from './session/session.module.js';
import { TeamModule } from './team/team.module.js';

@Module({
  imports: [
    DbModule,
    HttpModule,
    SessionModule,
    DesksModule,
    ClientsModule,
    TeamModule,
    CasesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
