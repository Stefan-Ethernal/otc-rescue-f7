import type { Case, User } from '@otc/contract';
import { urgentWords } from '../../lib/approval-words';
import {
  approvalsMissing,
  hasApproved,
  hasOwned,
  isOwner,
  waitsFor,
} from '../../lib/case-progress';
import { teamName } from '../../lib/words';

const eitherOf = new Intl.ListFormat('en-GB', { type: 'disjunction' });

/** `Nadia Berg or Nora Lind`. */
export const eitherWords = (names: readonly string[]): string => eitherOf.format(names);

/** Whether something can still be done with the case. */
export const isOpen = ({ status }: Case): boolean =>
  status === 'PENDING' || status === 'APPROVED' || status === 'PARTIALLY_SETTLED';

export type CaseAction = 'approve' | 'reject' | 'settle' | 'cancel' | 'handover';

/** What the API would let this person do now. The API decides; this only leaves out the impossible. */
export function allowedActions(user: User, c: Case): CaseAction[] {
  if (user.role === 'ADMIN') return [];
  switch (c.status) {
    case 'PENDING':
      return [
        ...(waitsFor(user, c) ? (['approve'] as const) : []),
        ...(mayReject(user, c) ? (['reject'] as const) : []),
        ...(mayDispose(user, c) ? (['cancel', 'handover'] as const) : []),
      ];
    case 'APPROVED':
      return ['settle', ...(mayDispose(user, c) ? (['cancel', 'handover'] as const) : [])];
    case 'PARTIALLY_SETTLED':
      return ['settle', ...(mayDispose(user, c) ? (['handover'] as const) : [])];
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
    if (user.role === 'ADMIN') {
      return `As an administrator you can only look. A trader or an approver of ${team} settles the rest. ${onlyOwner(c)} can hand it over.`;
    }
    const settled = 'A part is settled, so nobody can cancel this case any more.';
    return mayDispose(user, c) ? settled : `${settled} ${onlyOwner(c)} can hand it over.`;
  }
  if (!isOpen(c)) return null;
  if (user.role === 'ADMIN') {
    const who =
      c.status === 'PENDING'
        ? `${whoDecides(user, c)}${ownersOut(user, c)}`
        : `A trader or an approver of ${team} settles this case.`;
    return `As an administrator you can only look. ${who} ${onlyOwner(c)} can cancel it or hand it over.`;
  }
  const sentences: string[] = [];
  if (c.status === 'PENDING' && hasApproved(user, c)) {
    sentences.push(
      `You have approved this case. Another approver of ${team} has to approve it too.${ownersOut(user, c)}`,
      'If the team has no other approver, the case waits until it has one.',
      urgentWords(user),
    );
  } else if (c.status === 'PENDING' && !waitsFor(user, c)) {
    sentences.push(
      `${whoDecides(user, c)}${ownersOut(user, c)}`,
      approvalsMissing(c) > 1
        ? urgentWords(user)
        : 'No message is sent, so tell an approver if it is urgent.',
    );
  }
  if (!mayDispose(user, c)) {
    sentences.push(`${onlyOwner(c)} can cancel it or hand it over.`);
  }
  return sentences.length === 0 ? null : sentences.join(' ');
}

const onlyOwner = ({ owner }: Case) => `Only ${owner.name}, who owns it, or an approver`;

/**
 * Whom not to ask for the approval, as a further sentence. It names every owner but the reader and
 * holds for traders too, because the case does not tell who of them is an approver.
 */
function ownersOut(user: User, c: Case): string {
  const others = new Map([...c.previousOwners, c.owner].map(({ id, name }) => [id, name]));
  others.delete(user.id);
  if (others.size === 0) return '';
  return ` Nobody who owns or has owned it can approve or reject it, so not ${eitherWords([...others.values()])}.`;
}

/** For somebody who can neither approve nor reject the pending case, and has not approved it. */
function whoDecides(user: User, c: Case): string {
  const team = `team ${teamName(c.teamId)}`;
  const isOut = user.role === 'APPROVER' && hasOwned(user, c);
  const owned = isOwner(user, c) ? 'You own' : 'You have owned';
  const before = isOwner(user, c) ? '' : ' before';
  const [first] = c.approvals;
  if (first) {
    const second = `second approver of ${team} has to approve or reject it.`;
    return `${first.by.name} has approved this case. ${isOut ? `${owned} it${before}, so a ${second} If the team has no other approver, the case waits until it has one.` : `A ${second}`}`;
  }
  if (c.approvalsNeeded > 1) {
    return isOut
      ? `${owned} this case${before}, so two other approvers of ${team} have to approve it, or one of them rejects it. If the team has fewer, the case waits until it has them.`
      : `Two approvers of ${team} have to approve this case, or one of them rejects it.`;
  }
  return isOut
    ? `${owned} this case${before}, so another approver of ${team} has to approve or reject it.`
    : `An approver of ${team} has to approve or reject this case.`;
}

/** Also after one's own approval, as long as the case waits for another one. */
function mayReject(user: User, c: Case): boolean {
  return user.role === 'APPROVER' && !hasOwned(user, c);
}

/** Whether the person may cancel the case or hand it over, as far as its status allows that. */
function mayDispose(user: User, c: Case): boolean {
  return user.role === 'APPROVER' || isOwner(user, c);
}
