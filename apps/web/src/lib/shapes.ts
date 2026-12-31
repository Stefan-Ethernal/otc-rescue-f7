import type {
  Case,
  CasePage,
  CaseStatus,
  CaseSummary,
  Client,
  Desk,
  Eligibility,
  ImportLineError,
  ImportResult,
  IneligibilityReason,
  Role,
  TeamMember,
  User,
} from '@otc/contract';
import { z } from 'zod';

// Before the first schema: Zod would try to compile it, which the content security policy forbids.
z.config({ jitless: true });

/** What the API answers, read before anything is shown. A field too many is left out. */

const role = z.enum(['TRADER', 'APPROVER', 'ADMIN']) satisfies z.ZodType<Role>;

export const userShape = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role,
  teamId: z.string().nullable(),
}) satisfies z.ZodType<User>;

export const teamShape = z.array(
  z.object({ id: z.string(), name: z.string(), role }) satisfies z.ZodType<TeamMember>,
);

const deskShape = z.object({
  id: z.string(),
  name: z.string(),
  min: z.string(),
  max: z.string(),
  currencies: z.array(z.string()),
  perimeter: z.array(z.string()),
  feeTiers: z.array(z.object({ upTo: z.string(), feePct: z.string() })),
  hasAgreement: z.boolean(),
  timezone: z.string(),
  cutoff: z.string(),
  openLimit: z.string(),
}) satisfies z.ZodType<Desk>;

export const desksShape = z.array(deskShape);

const clientShape = z.object({
  id: z.string(),
  name: z.string(),
  jurisdiction: z.string(),
  consentExpiresOn: z.string(),
  teamId: z.string(),
  consentValid: z.boolean(),
}) satisfies z.ZodType<Client>;

export const clientsShape = z.array(clientShape);

const reason = z.enum([
  'AMOUNT_BELOW_MIN',
  'AMOUNT_ABOVE_MAX',
  'CURRENCY_NOT_SUPPORTED',
  'JURISDICTION_OUTSIDE_PERIMETER',
  'NO_AGREEMENT',
  'PAST_CUTOFF',
  'OPEN_LIMIT_REACHED',
]) satisfies z.ZodType<IneligibilityReason>;

export const eligibilityShape = z.object({
  asOf: z.string(),
  eligible: z.array(
    z.object({
      deskId: z.string(),
      deskName: z.string(),
      feePct: z.string(),
      feeAmount: z.string(),
    }),
  ),
  ineligible: z.array(
    z.object({ deskId: z.string(), deskName: z.string(), reasons: z.array(reason) }),
  ),
}) satisfies z.ZodType<Eligibility>;

const status = z.enum([
  'PENDING',
  'APPROVED',
  'PARTIALLY_SETTLED',
  'REJECTED',
  'SETTLED',
  'CANCELLED',
]) satisfies z.ZodType<CaseStatus>;

const person = z.object({ id: z.string(), name: z.string() });

const caseSummaryShape = z.object({
  id: z.string(),
  status,
  teamId: z.string(),
  clientId: z.string(),
  clientName: z.string(),
  side: z.enum(['BUY', 'SELL']),
  asset: z.enum(['BTC', 'ETH', 'USDC']),
  currency: z.string(),
  amount: z.string(),
  approvalsNeeded: z.literal([0, 1, 2]),
  approvals: z.array(z.object({ by: person, at: z.string() })),
  settledAmount: z.string(),
  settlements: z.array(
    z.object({ amount: z.string(), reference: z.string(), at: z.string(), by: person }),
  ),
  deskId: z.string(),
  deskName: z.string(),
  feePct: z.string(),
  feeAmount: z.string(),
  createdAt: z.string(),
  createdBy: person,
  owner: person,
  previousOwners: z.array(person),
}) satisfies z.ZodType<CaseSummary>;

export const caseShape = caseSummaryShape.extend({
  events: z.array(
    z.object({
      type: z.enum(['CREATED', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED', 'HANDED_OVER']),
      at: z.string(),
      by: person,
      note: z.string().nullable(),
    }),
  ),
}) satisfies z.ZodType<Case>;

export const casePageShape = z.object({
  items: z.array(caseSummaryShape),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
}) satisfies z.ZodType<CasePage>;

export const importResultShape = z.object({
  created: z.number(),
  updated: z.number(),
}) satisfies z.ZodType<ImportResult>;

/** Any `code`: a 500 carries `INTERNAL_ERROR`, which `ErrorCode` does not have. */
export const errorShape = z.object({
  code: z.string(),
  message: z.string().min(1),
  details: z.unknown().optional(),
});

export const deskIneligibleShape = z.object({ reasons: z.array(reason) });

export const importInvalidShape = z.object({
  errors: z.array(
    z.object({ line: z.number(), message: z.string() }) satisfies z.ZodType<ImportLineError>,
  ),
});
