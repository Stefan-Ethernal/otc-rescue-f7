import { z } from 'zod';
import { parseAmount } from '../domain/money.js';
import { text } from '../http/schemas.js';

/** As long as an import lets the id of a client be. */
const id = text(100);

/** Money of a request, in hundredths. */
const amount = z.string().transform((value, context) => {
  const hundredths = parseAmount(value);
  if (hundredths !== null) return hundredths;
  context.addIssue({
    code: 'custom',
    message: 'has to be more than zero, with up to 12 digits and up to two decimals',
  });
  return z.NEVER;
});

export const tradeRequest = z.object({
  clientId: id,
  side: z.enum(['BUY', 'SELL']),
  asset: z.enum(['BTC', 'ETH', 'USDC']),
  currency: z.string().regex(/^[A-Z]{3}$/, 'has to be three capital letters'),
  amount,
});

export type ValidTradeRequest = z.infer<typeof tradeRequest>;

export const createCaseRequest = tradeRequest.extend({
  deskId: id,
  // Not `z.uuid()`, which refuses the versions that it does not know (decision D6)
  requestId: z.string().pipe(z.guid('has to be a UUID')),
});

export type ValidCreateCaseRequest = z.infer<typeof createCaseRequest>;

/** The reason of a rejection or a cancellation, the reference of a settlement, the note of a handover. */
export const note = text(500);

/** Without an amount, or with `null`, it settles all that is left (decision D26). */
export const settlement = z.object({ amount: amount.nullish(), reference: note });

export const handover = z.object({ userId: id, note: note.nullish() });
