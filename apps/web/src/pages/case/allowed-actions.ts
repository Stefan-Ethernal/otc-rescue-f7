import type { Case, User } from '@otc/contract';
import { urgentWords } from '../../lib/approval-words';
import { approvalsMissing, hasApproved, waitsFor } from '../../lib/case-progress';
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
      return ['settle'];
    case 'REJECTED':
    case 'SETTLED':
    case 'CANCELLED':
      return [];
  }
}

/**
 * Who has to act where this person cannot, or why nobody can cancel any more; `null` where they can do
 * it all, or the case is final.
 */
export function whyNot(user: User, c: Case): string | null {
  const team = `team ${teamName(c.teamId)}`;
  if (c.status === 'PARTIALLY_SETTLED') {
    return user.role === 'ADMIN'
      ? `As an administrator you can only look. A trader or an approver of ${team} settles the rest.`
      : 'A part is settled, so nobody can cancel this case any more. It can only be settled further.';
  }
  const isOpen = c.status === 'PENDING' || c.status === 'APPROVED';
  if (!isOpen) return null;
  if (user.role === 'ADMIN') {
    return c.status === 'PENDING'
      ? `As an administrator you can only look. ${whoDecides(user, c)}`
      : `As an administrator you can only look. A trader or an approver of ${team} settles this case.`;
  }
  const sentences: string[] = [];
  if (c.status === 'PENDING' && hasApproved(user, c)) {
    sentences.push(
      `You have approved this case. Another approver of ${team} has to approve it too.`,
      // Without a name: the API does not say whether the creator could approve otherwise.
      'The person who created a case cannot approve it.',
      'If the team has no other approver, the case waits until it has one.',
      urgentWords(user),
    );
  } else if (c.status === 'PENDING' && !waitsFor(user, c)) {
    sentences.push(
      whoDecides(user, c),
      approvalsMissing(c) > 1
        ? urgentWords(user)
        : 'No message is sent, so tell an approver if it is urgent.',
    );
  }
  if (cancelling(user, c).length === 0) {
    sentences.push(`Only ${c.createdBy.name}, who created it, or an approver can cancel it.`);
  }
  return sentences.length === 0 ? null : sentences.join(' ');
}

/** For somebody who can neither approve nor reject the pending case, and has not approved it. */
function whoDecides(user: User, c: Case): string {
  const team = `team ${teamName(c.teamId)}`;
  const isOwn = user.role === 'APPROVER' && user.id === c.createdBy.id;
  const [first] = c.approvals;
  if (first) {
    const second = `second approver of ${team} has to approve or reject it.`;
    return `${first.by.name} has approved this case. ${isOwn ? `You created it, so a ${second} If the team has no other approver, the case waits until it has one.` : `A ${second}`}`;
  }
  if (c.approvalsNeeded > 1) {
    return isOwn
      ? `You created this case, so two other approvers of ${team} have to approve it, or one of them rejects it. If the team has fewer, the case waits until it has them.`
      : `Two approvers of ${team} have to approve this case, or one of them rejects it.`;
  }
  return isOwn
    ? `You created this case, so another approver of ${team} has to approve or reject it.`
    : `An approver of ${team} has to approve or reject this case.`;
}

/** Also after one's own approval, as long as the case waits for another one. */
function mayReject(user: User, c: Case): boolean {
  return user.role === 'APPROVER' && user.id !== c.createdBy.id;
}

function cancelling(user: User, c: Case): readonly 'cancel'[] {
  return user.role === 'APPROVER' || user.id === c.createdBy.id ? ['cancel'] : [];
}
