import type { Case, CaseEvent, CaseEventType } from '@otc/contract';
import { formatMoment } from '../../lib/format';
import { Section } from '../../ui/page';

/** What the person of an event did: `Nadia Berg approved …`. */
export const eventWords: Record<CaseEventType, string> = {
  CREATED: 'created',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  SETTLED: 'settled',
  CANCELLED: 'cancelled',
};

const dots: Record<CaseEventType, string> = {
  CREATED: 'bg-accent',
  APPROVED: 'bg-approved',
  REJECTED: 'bg-rejected',
  SETTLED: 'bg-settled',
  CANCELLED: 'bg-cancelled',
};

/** What somebody typed: plain text with its line breaks, broken anywhere rather than too wide. */
export function TypedText({ children }: { children: string }) {
  return <span className="wrap-anywhere whitespace-pre-wrap">{children}</span>;
}

/** Which of two approvals an event is, where the case needs two and did not get by with one. */
function historyWords(c: Case, { type }: CaseEvent, index: number): string {
  const whole = `${eventWords[type]} the case`;
  if (type !== 'APPROVED' || c.approvalsNeeded < 2) return whole;
  const before = c.events.slice(0, index).filter((event) => event.type === 'APPROVED').length;
  if (before > 0) return 'gave the second of two approvals';
  if (c.approvals.length > 1) return 'gave the first of two approvals';
  switch (c.status) {
    case 'PENDING':
    case 'REJECTED': // only a pending case can be rejected, so a second approval was missing
      return 'gave the first of two approvals';
    case 'CANCELLED': // either still pending, or an older case that was approved with one approval
      return 'gave one approval';
    case 'APPROVED':
    case 'PARTIALLY_SETTLED':
    case 'SETTLED':
      return whole; // an older case, for which one approval was enough
  }
}

export function CaseHistory({ c }: { c: Case }) {
  return (
    <Section title="History">
      <ol aria-label="History" className="grid gap-5">
        {c.events.map((event, index) => {
          const { type, at, by, note } = event;
          return (
            // Events are only ever added at the end, so the place of one never changes.
            <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
              <span aria-hidden="true" className={`mt-1.5 size-3 rounded-full ${dots[type]}`} />
              <div>
                <p className="font-medium">{`${by.name} ${historyWords(c, event, index)}`}</p>
                <p className="text-sm text-quiet">
                  <time dateTime={at}>{formatMoment(at)}</time>
                </p>
                {note !== null && (
                  <p className="mt-1.5">
                    {`${type === 'SETTLED' ? 'Reference' : 'Reason'}: `}
                    <TypedText>{note}</TypedText>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
