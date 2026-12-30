import { Controller, Get, Param, Post, Res } from '@nestjs/common';
import type { Case, User } from '@otc/contract';
import type { Response } from 'express';
import { DbService } from '../db/db.service.js';
import { AsOf, CurrentUser, Roles, ValidBody } from '../http/decorators.js';
import { CaseCreationService } from './case-creation.service.js';
import { createCaseRequest, type ValidCreateCaseRequest } from './case-schemas.js';
import { CaseStore, teamSeenBy, toCase } from './case-store.js';

@Controller('api/cases')
export class CasesController {
  constructor(
    private readonly creation: CaseCreationService,
    private readonly cases: CaseStore,
    private readonly database: DbService,
  ) {}

  /** 201 with a new case, 200 with the one that the same request has created before. */
  @Roles('TRADER', 'APPROVER')
  @Post()
  async create(
    @ValidBody(createCaseRequest) request: ValidCreateCaseRequest,
    @CurrentUser() user: User,
    @AsOf() now: Date,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Case> {
    const { stored, isNew } = await this.creation.create(request, user, now);
    response.status(isNew ? 201 : 200);
    return toCase(stored);
  }

  @Get(':id')
  async read(@Param('id') id: string, @CurrentUser() user: User): Promise<Case> {
    const stored = await this.cases.find(this.database.db, id, teamSeenBy(user));
    if (!stored) throw await this.cases.notFound(this.database.db, id, user);
    return toCase(stored);
  }
}
