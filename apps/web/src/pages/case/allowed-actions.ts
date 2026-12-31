import type { Case, User } from '@otc/contract';
import { hasApproved, waitsFor } from '../../lib/case-progress';
import { teamName } from '../../lib/words';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel';

/** What the API would let this person do now. The API decides; this only leaves out the impossible. */
export function allowedActions(user: User, c: Case): CaseAction[] {
  if (user.role === 'ADMIN') return [];
  switch (c.status) {
    case 'PENDING':
      return [
        ...(waitsFor(user, c) ? (['approve'] as const) : []),
        ...(mayReject(user, c) ? (['reject'] as const) : []),
        ...cancelling(user, c),
      ];
    case 'APPROVED':
      return ['settle', ...cancelling(user, c)];
    case 'PARTIALLY_SETTLED':
    case 'REJECTED':
    case 'SETTLED':
    case 'CANCELLED':
      return [];
  }
}

/** Who has to act where this person cannot; `null` where they can do it all, or nobody can. */
export function whyNot(user: User, c: Case): string | null {
  const isOpen = c.status === 'PENDING' || c.status === 'APPROVED';
  if (!isOpen) return null;
  const team = `team ${teamName(c.teamId)}`;
  if (user.role === 'ADMIN') {
    return c.status === 'PENDING'
      ? `As an administrator you can only look. An approver of ${team} has to approve or reject this case.`
      : `As an administrator you can only look. A trader or an approver of ${team} settles this case.`;
  }
  const sentences: string[] = [];
  if (c.status === 'PENDING' && hasApproved(user, c)) {
    sentences.push(
      `You have approved this case. Another approver of ${team} has to approve it too before the trade can go ahead.`,
    );
  } else if (c.status === 'PENDING' && !waitsFor(user, c)) {
    sentences.push(
      user.role === 'APPROVER'
        ? `You created this case, so another approver of ${team} has to approve or reject it.`
        : `An approver of ${team} has to approve or reject this case.`,
    );
  }
  if (cancelling(user, c).length === 0) {
    sentences.push(`Only ${c.createdBy.name}, who created it, or an approver can cancel it.`);
  }
  return sentences.length === 0 ? null : sentences.join(' ');
}

/** Also after one's own approval, as long as the case waits for another one. */
function mayReject(user: User, c: Case): boolean {
  return user.role === 'APPROVER' && user.id !== c.createdBy.id;
}

function cancelling(user: User, c: Case): readonly 'cancel'[] {
  return user.role === 'APPROVER' || user.id === c.createdBy.id ? ['cancel'] : [];
}
