import type { Case, CaseEvent, CaseEventType, Person, Settlement, User } from '@otc/contract';
import { formatMoment, formatMoney } from '../../lib/format';
import { Section } from '../../ui/page';

/** What the person of an event did: `Nadia Berg approved …`. */
const eventWords: Record<CaseEventType, string> = {
  CREATED: 'created',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  SETTLED: 'settled',
  CANCELLED: 'cancelled',
  HANDED_OVER: 'handed over',
};

const dots: Record<CaseEventType, string> = {
  CREATED: 'bg-accent',
  APPROVED: 'bg-approved',
  REJECTED: 'bg-rejected',
  SETTLED: 'bg-settled',
  CANCELLED: 'bg-cancelled',
  HANDED_OVER: 'bg-accent',
};

/** What the note of an event is called. */
const noteWords: Record<CaseEventType, string> = {
  CREATED: 'Note',
  APPROVED: 'Note',
  REJECTED: 'Reason',
  SETTLED: 'Reference',
  CANCELLED: 'Reason',
  HANDED_OVER: 'Note',
};

/** What somebody typed: plain text with its line breaks, broken anywhere rather than too wide. */
export function TypedText({ children }: { children: string }) {
  return <span className="wrap-anywhere whitespace-pre-wrap">{children}</span>;
}

export interface RecordedSettlement extends Settlement {
  /** Whether it settled the whole case at once, all that was left of it, or only a part. */
  readonly share: 'whole' | 'rest' | 'part';
}

/** What the event at this place settled. The events `SETTLED` and the settlements have one order. */
export function settlementAt(c: Case, index: number): RecordedSettlement | undefined {
  if (c.events[index]?.type !== 'SETTLED') return undefined;
  const place = c.events.slice(0, index).filter(({ type }) => type === 'SETTLED').length;
  const settlement = c.settlements[place];
  if (settlement === undefined) return undefined;
  const isLast = c.status === 'SETTLED' && place === c.settlements.length - 1;
  return { ...settlement, share: !isLast ? 'part' : place === 0 ? 'whole' : 'rest' };
}

/** From whom to whom the handover at this place led. The owners stand in the order of the handovers. */
export function handoverAt(c: Case, index: number): { from: Person; to: Person } | undefined {
  if (c.events[index]?.type !== 'HANDED_OVER') return undefined;
  const place = c.events.slice(0, index).filter(({ type }) => type === 'HANDED_OVER').length;
  const [from, to] = [...c.previousOwners, c.owner].slice(place);
  return from && to && { from, to };
}

/** What the event did to the case, for the person who reads it: `Nora Lind approved it`. */
export function deedWords(c: Case, index: number, reader: User): string {
  const event = c.events[index];
  if (event === undefined) return '';
  const who = event.by.id === reader.id ? 'You yourself' : event.by.name;
  const handover = handoverAt(c, index);
  if (handover) {
    const { to } = handover;
    if (to.id === event.by.id) return `${who} took it over`;
    return `${who} handed it over to ${to.id === reader.id ? 'you' : to.name}`;
  }
  const settlement = settlementAt(c, index);
  if (settlement === undefined || settlement.share === 'whole') {
    return `${who} ${eventWords[event.type]} it`;
  }
  const amount = formatMoney(settlement.amount, c.currency);
  return settlement.share === 'rest'
    ? `${who} settled the rest of it, ${amount}`
    : `${who} settled ${amount} of it`;
}

/** With the amount of a settlement, and which of two approvals it is, where the case needs two. */
function historyWords(c: Case, { type, by }: CaseEvent, index: number): string {
  const whole = `${eventWords[type]} the case`;
  const handover = handoverAt(c, index);
  if (handover) {
    const { from, to } = handover;
    if (to.id === by.id) return `took the case over from ${from.name}`;
    // An approver can hand over the case of somebody else.
    const origin = from.id === by.id ? '' : ` from ${from.name}`;
    return `handed the case over${origin} to ${to.name}`;
  }
  const settlement = settlementAt(c, index);
  if (settlement) {
    const amount = formatMoney(settlement.amount, c.currency);
    switch (settlement.share) {
      case 'whole':
        return `settled the whole case, ${amount}`;
      case 'rest':
        return `settled the rest of the case, ${amount}`;
      case 'part':
        return `settled ${amount} of the case`;
    }
  }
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
                    {`${noteWords[type]}: `}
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
