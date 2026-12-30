import { Controller, HttpCode, Post } from '@nestjs/common';
import type { Eligibility, User } from '@otc/contract';
import { AsOf, CurrentUser, Roles, ValidBody } from '../http/decorators.js';
import { tradeRequest, type ValidTradeRequest } from './case-schemas.js';
import { TradeCheckService } from './trade-check.service.js';

@Controller('api/eligibility')
export class EligibilityController {
  constructor(private readonly trades: TradeCheckService) {}

  @Roles('TRADER', 'APPROVER')
  @Post()
  @HttpCode(200)
  async findDesks(
    @ValidBody(tradeRequest) trade: ValidTradeRequest,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Eligibility> {
    const client = await this.trades.requireClient(trade.clientId, user.teamId);
    return this.trades.assessAll(client, trade, now);
  }
}
