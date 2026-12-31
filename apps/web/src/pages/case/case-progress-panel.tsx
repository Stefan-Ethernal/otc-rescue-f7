import type { Case } from '@otc/contract';
import { type ReactNode, useId } from 'react';
import { amountLeft, approvalsMissing } from '../../lib/case-progress';
import { formatMoment, formatMoney } from '../../lib/format';
import { Facts } from '../../ui/facts';
import { Section } from '../../ui/page';
import { TypedText } from './case-history';

/** Who has approved and what is missing; how much is settled and how much is left. */
export function CaseProgressPanel({ c }: { c: Case }) {
  const isApproved =
    c.status === 'APPROVED' || c.status === 'PARTIALLY_SETTLED' || c.status === 'SETTLED';
  return (
    <div className="grid gap-6 border-t border-line pt-4 md:grid-cols-2">
      <Approvals c={c} />
      {/* Before the approval, and after a rejection or cancellation, nothing is there to settle. */}
      {isApproved && <SettledShare c={c} />}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="grid min-w-0 content-start gap-3">
      <h3 id={titleId} className="font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Approvals({ c }: { c: Case }) {
  const { approvals, approvalsNeeded } = c;
  const missing = approvalsMissing(c);
  return (
    <Group title="Approval">
      {missing > 0 && approvalsNeeded > 1 && (
        <p className="text-xl font-semibold tabular-nums">
          {`${approvals.length} of ${approvalsNeeded}`}
        </p>
      )}
      {approvals.length > 0 && (
        <ol aria-label="Approvals" className="grid gap-2">
          {approvals.map(({ by, at }) => (
            <li key={by.id}>
              <span className="block font-medium break-words">{by.name}</span>
              <Moment at={at} />
            </li>
          ))}
        </ol>
      )}
      <p className="text-quiet">{approvalWords(c, missing)}</p>
    </Group>
  );
}

function approvalWords(c: Case, missing: number): string | null {
  const { approvals, approvalsNeeded, status } = c;
  if (approvalsNeeded === 0) return 'This amount needs no approval.';
  if (missing > 0) {
    if (approvals.length > 0) return 'One more approval is needed.';
    return missing === 1
      ? 'One approval is needed.'
      : 'Two approvals are needed, by two different approvers.';
  }
  if (approvals.length === 0) return 'Nobody approved it.';
  const isEnded = status === 'REJECTED' || status === 'CANCELLED';
  // An ended case may have waited for the second one, or be an older one: the API does not say.
  return approvals.length < approvalsNeeded && !isEnded
    ? 'One approval was enough when this case was approved.'
    : null;
}

function SettledShare({ c }: { c: Case }) {
  return (
    <Group title="Settlement">
      <progress
        aria-label="Settled so far"
        value={c.settledAmount}
        max={c.amount}
        className="h-2.5 w-full appearance-none overflow-hidden rounded-full border border-line-strong bg-page [&::-moz-progress-bar]:bg-settled [&::-webkit-progress-bar]:bg-page [&::-webkit-progress-value]:bg-settled"
      />
      <Facts
        items={[
          { label: 'Settled', value: formatMoney(c.settledAmount, c.currency) },
          { label: 'Left to settle', value: formatMoney(amountLeft(c), c.currency) },
        ]}
      />
    </Group>
  );
}

function Moment({ at }: { at: string }) {
  return (
    <time dateTime={at} className="text-sm text-quiet">
      {formatMoment(at)}
    </time>
  );
}

/** Every settlement, the oldest first; nothing before the first one. */
export function SettlementList({ c }: { c: Case }) {
  if (c.settlements.length === 0) return null;
  return (
    <Section title="Settlements">
      <ol aria-label="Settlements" className="grid gap-4">
        {c.settlements.map(({ amount, reference, at, by }, index) => (
          // Settlements are only ever added at the end, and two of them may be equal.
          <li key={index} className="min-w-0">
            <p className="font-medium tabular-nums">{formatMoney(amount, c.currency)}</p>
            <p>
              {'Reference: '}
              <TypedText>{reference}</TypedText>
            </p>
            <p className="text-sm break-words text-quiet">
              {`${by.name}, `}
              <Moment at={at} />
            </p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
