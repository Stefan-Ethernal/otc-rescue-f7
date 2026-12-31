import type { CaseEvent, CaseEventType } from '@otc/contract';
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

export function CaseHistory({ events }: { events: readonly CaseEvent[] }) {
  return (
    <Section title="History">
      <ol aria-label="History" className="grid gap-5">
        {events.map(({ type, at, by, note }, index) => (
          // Events are only ever added at the end, so the place of one never changes.
          <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <span aria-hidden="true" className={`mt-1.5 size-3 rounded-full ${dots[type]}`} />
            <div>
              <p className="font-medium">{`${by.name} ${eventWords[type]} the case`}</p>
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
        ))}
      </ol>
    </Section>
  );
}
