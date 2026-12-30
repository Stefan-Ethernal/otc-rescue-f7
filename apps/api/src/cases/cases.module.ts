import { Module } from '@nestjs/common';
import { CaseActionsController } from './case-actions.controller.js';
import { CaseActionsService } from './case-actions.service.js';
import { CaseCreationService } from './case-creation.service.js';
import { CaseListController } from './case-list.controller.js';
import { CaseListService } from './case-list.service.js';
import { CaseStore } from './case-store.js';
import { CasesController } from './cases.controller.js';
import { EligibilityController } from './eligibility.controller.js';
import { TradeCheckService } from './trade-check.service.js';

@Module({
  controllers: [
    CaseListController, // first, or `/cases/export` would be taken for the id of a case
    CasesController,
    CaseActionsController,
    EligibilityController,
  ],
  providers: [
    CaseStore,
    TradeCheckService,
    CaseCreationService,
    CaseListService,
    CaseActionsService,
  ],
})
export class CasesModule {}
