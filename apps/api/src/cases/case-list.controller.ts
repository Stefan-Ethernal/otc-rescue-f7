import { Controller, Get, Res } from '@nestjs/common';
import type { CasePage, User } from '@otc/contract';
import type { Response } from 'express';
import { AsOf, CurrentUser, ValidQuery } from '../http/decorators.js';
import {
  type CaseFilter,
  caseFilter,
  type CasePageQuery,
  casePageQuery,
} from './case-list-query.js';
import { CaseListService } from './case-list.service.js';

@Controller('api/cases')
export class CaseListController {
  constructor(private readonly cases: CaseListService) {}

  @Get()
  list(
    @ValidQuery(casePageQuery) query: CasePageQuery,
    @CurrentUser() user: User,
  ): Promise<CasePage> {
    return this.cases.list(query, user);
  }

  /** The narrowed list as a file, named after the day of the request in UTC. */
  @Get('export')
  async export(
    @ValidQuery(caseFilter) filter: CaseFilter,
    @CurrentUser() user: User,
    @AsOf() now: Date,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const csv = await this.cases.export(filter, user);
    const day = now.toISOString().slice(0, 'YYYY-MM-DD'.length);
    response.attachment(`otc-cases-${day}.csv`); // sets the content type too
    return csv;
  }
}
