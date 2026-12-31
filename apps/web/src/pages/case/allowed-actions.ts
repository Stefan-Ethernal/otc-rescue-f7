import type { Case, User } from '@otc/contract';
import { teamName } from '../../lib/words';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel';

/** What the API would let this person do now. The API decides; this only leaves out the impossible. */
export function allowedActions(user: User, c: Case): CaseAction[] {
  if (user.role === 'ADMIN') return [];
  switch (c.status) {
    case 'PENDING':
      return [...(mayDecide(user, c) ? DECISIONS : []), ...cancelling(user, c)];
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
  if (c.status === 'PENDING' && !mayDecide(user, c)) {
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

const DECISIONS = ['approve', 'reject'] as const;

function mayDecide(user: User, c: Case): boolean {
  return user.role === 'APPROVER' && user.id !== c.createdBy.id;
}

function cancelling(user: User, c: Case): readonly 'cancel'[] {
  return user.role === 'APPROVER' || user.id === c.createdBy.id ? ['cancel'] : [];
}
