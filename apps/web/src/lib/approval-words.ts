import type { CaseSummary, User } from '@otc/contract';

const names = new Intl.ListFormat('en-GB', { type: 'conjunction' });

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
