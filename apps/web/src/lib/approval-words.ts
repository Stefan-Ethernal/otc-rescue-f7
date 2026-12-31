import type { CaseSummary, User } from '@otc/contract';

const names = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const alternatives = new Intl.ListFormat('en-GB', { type: 'disjunction' });

/** For whoever asks for a trade that needs two approvals. */
export const TWO_BESIDES_YOU =
  'This needs two approvers besides you, so at least three in your team. With fewer, the case waits.';

/** Whom to tell, for somebody of the team that owns the case. */
export function urgentWords({ role }: User): string {
  const whom = role === 'APPROVER' ? 'the other approvers' : 'the approvers';
  return `No message is sent, so tell ${whom} of your team if it is urgent.`;
}

/** `Approved by Nadia Berg (1 of 2)`, for a pending case that has an approval. */
export function givenWords(c: CaseSummary, reader?: User): string {
  return `Approved by ${approverNames(c, reader)} (${c.approvals.length} of ${c.approvalsNeeded})`;
}

/** Everybody who has approved, the first one first. The `reader` is called "you". */
export function approverNames({ approvals }: CaseSummary, reader?: User): string {
  return names.format(approvals.map(({ by }) => (by.id === reader?.id ? 'you' : by.name)));
}

/**
 * Who can give no further approval: everybody who has owned the case or approved it, each once. The
 * `reader`, when among them, comes first and is called "you".
 */
export function excludedNames(c: CaseSummary, reader: User): string {
  const people = [...c.previousOwners, c.owner, ...c.approvals.map(({ by }) => by)];
  const nameOf = new Map(people.map(({ id, name }) => [id, name]));
  const isReaderIn = nameOf.delete(reader.id);
  return alternatives.format([...(isReaderIn ? ['you'] : []), ...nameOf.values()]);
}

/** Whose approvals a pending case still needs once it has been handed over. */
export function neededWords(c: CaseSummary, reader: User): string {
  const given = c.approvals.length;
  const excluded = excludedNames(c, reader);
  if (c.approvalsNeeded - given > 1) {
    return `Two approvals are needed, from two approvers who have never owned the case: not from ${excluded}. With fewer, the case waits.`;
  }
  const from = given > 0 ? 'neither owned nor approved' : 'never owned';
  return `One ${given > 0 ? 'more ' : ''}approval is needed, from an approver who has ${from} the case: not from ${excluded}. If there is none, the case waits.`;
}
