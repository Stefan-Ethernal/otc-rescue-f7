import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import type { Case, User } from '@otc/contract';
import { z } from 'zod';
import { AsOf, CurrentUser, Roles, ValidBody } from '../http/decorators.js';
import { CaseActionsService } from './case-actions.service.js';
import { handover, note, settlement } from './case-schemas.js';
import { toCase } from './case-store.js';

const rejection = z.object({ reason: note });
const cancellation = z.object({ reason: note.nullish() }).optional();

@Controller('api/cases/:id')
export class CaseActionsController {
  constructor(private readonly actions: CaseActionsService) {}

  /** Takes no body, so whatever is sent is not even read. */
  @Roles('APPROVER')
  @Post('approve')
  @HttpCode(200)
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Case> {
    return toCase(await this.actions.act(id, { action: 'approve', user, now, note: null }));
  }

  @Roles('APPROVER')
  @Post('reject')
  @HttpCode(200)
  async reject(
    @Param('id') id: string,
    @ValidBody(rejection) { reason }: z.infer<typeof rejection>,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Case> {
    return toCase(await this.actions.act(id, { action: 'reject', user, now, note: reason }));
  }

  @Roles('TRADER', 'APPROVER')
  @Post('settle')
  @HttpCode(200)
  async settle(
    @Param('id') id: string,
    @ValidBody(settlement) { amount = null, reference }: z.infer<typeof settlement>,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Case> {
    return toCase(
      await this.actions.act(id, { action: 'settle', user, now, note: reference, amount }),
    );
  }

  @Roles('TRADER', 'APPROVER')
  @Post('cancel')
  @HttpCode(200)
  async cancel(
    @Param('id') id: string,
    @ValidBody(cancellation) body: z.infer<typeof cancellation>,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Case> {
    const reason = body?.reason ?? null;
    return toCase(await this.actions.act(id, { action: 'cancel', user, now, note: reason }));
  }

  @Roles('TRADER', 'APPROVER')
  @Post('handover')
  @HttpCode(200)
  async handOver(
    @Param('id') id: string,
    @ValidBody(handover) { userId, note: words = null }: z.infer<typeof handover>,
    @CurrentUser() user: User,
    @AsOf() now: Date,
  ): Promise<Case> {
    return toCase(
      await this.actions.act(id, {
        action: 'handover',
        user,
        now,
        note: words,
        receiverId: userId,
      }),
    );
  }
}
