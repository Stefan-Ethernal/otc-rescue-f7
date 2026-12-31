import type { EligibleDesk, TradeRequest } from '@otc/contract';
import { z } from 'zod';
import { isRefusal } from '../../lib/api';
import { readAmount } from '../../lib/amount';

const side = z.enum(['BUY', 'SELL']);
const asset = z.enum(['BTC', 'ETH', 'USDC']);

/** What is in the fields; empty or `null` where nothing is chosen yet. */
const entryShape = z.object({
  clientId: z.string(),
  side: side.nullable(),
  asset: asset.nullable(),
  currency: z.string(),
  /** As it was typed. */
  amount: z.string(),
});

const confirmationShape = z.object({
  trade: z.object({
    clientId: z.string(),
    side,
    asset,
    currency: z.string(),
    amount: z.string().regex(/^\d{1,12}\.\d{2}$/),
  }) satisfies z.ZodType<TradeRequest>,
  clientName: z.string(),
  /** As it was offered: a new search after a reload could answer differently. */
  desk: z.object({
    deskId: z.string(),
    deskName: z.string(),
    feePct: z.string(),
    feeAmount: z.string(),
  }) satisfies z.ZodType<EligibleDesk>,
  /** One per confirmation: sent again, it leads to the same case. */
  requestId: z.guid(),
  /** The request was sent, and nothing has proved yet what became of it. */
  isOutstanding: z.boolean(),
});

const draftShape = z.object({ entry: entryShape, confirmation: confirmationShape.nullable() });

export type Entry = z.infer<typeof entryShape>;
export type Confirmation = z.infer<typeof confirmationShape>;
export type Draft = z.infer<typeof draftShape>;

export const emptyDraft: Draft = {
  entry: { clientId: '', side: null, asset: null, currency: '', amount: '' },
  confirmation: null,
};

const keyOf = (userId: string) => `otc-rescue.new-request.${userId}`;

/** What this person left in this tab. A damaged draft is dropped. */
export function readDraft(userId: string): Draft {
  const stored = sessionStorage.getItem(keyOf(userId));
  if (stored === null) return emptyDraft;
  const draft = draftShape.safeParse(parseJson(stored));
  if (draft.success) return draft.data;
  deleteDraft(userId);
  return emptyDraft;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined; // which no draft is
  }
}

export function writeDraft(userId: string, draft: Draft): void {
  sessionStorage.setItem(keyOf(userId), JSON.stringify(draft));
}

export function deleteDraft(userId: string): void {
  sessionStorage.removeItem(keyOf(userId));
}

/** The trade to ask the desks for, once every field is filled in. */
export function tradeOf({ clientId, side, asset, currency, amount }: Entry): TradeRequest | null {
  const reading = readAmount(amount);
  if (clientId === '' || side === null || asset === null || currency === '' || !reading.ok) {
    return null;
  }
  return { clientId, side, asset, currency, amount: reading.amount };
}

/**
 * Only a refusal by the API itself proves that no case was created. After anything else the
 * confirmation stays as it is, so that trying again leads to the same case.
 */
export function draftAfterFailure(draft: Draft, error: unknown): Draft {
  return isRefusal(error) ? { entry: draft.entry, confirmation: null } : draft;
}
