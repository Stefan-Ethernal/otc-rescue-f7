import type { Case, TeamMember, User } from '@otc/contract';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { approverNames } from '../../lib/approval-words';
import { approvalsMissing, hasApproved, isOwner } from '../../lib/case-progress';
import { failureWords, roleWords } from '../../lib/words';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Select } from '../../ui/select';
import { eitherWords } from './allowed-actions';

type TeamQuery = UseQueryResult<TeamMember[]>;

/** Who of the team can become the owner: not who owns the case already, nor who has approved it. */
export function receiversOf(c: Case, team: readonly TeamMember[]): TeamMember[] {
  return team.filter(({ id }) => id !== c.owner.id && !c.approvals.some(({ by }) => by.id === id));
}

/** Whether the team is known and has nobody who could take the case over. */
export function hasNoReceiver(c: Case, { data }: TeamQuery): boolean {
  return data !== undefined && receiversOf(c, data).length === 0;
}

/** Why the case cannot be sent to anybody yet. */
export function missingReceiverWords({ data, isError }: TeamQuery): string {
  if (data !== undefined) return 'Choose who takes the case over.';
  return isError
    ? 'Nobody can be chosen yet. Load your team again first.'
    : 'Your team is still being loaded. Wait a moment.';
}

/** `The approval by Nadia Berg stays.`; nothing where nobody has approved. */
export function approvalsStayWords(c: Case, reader: User): string {
  if (c.approvals.length === 0) return '';
  const names = approverNames(c, reader);
  return c.approvals.length === 1
    ? `The approval by ${names} stays.`
    : `The approvals by ${names} stay.`;
}

/** What a handover changes, whoever receives the case. */
export function handoverMeaning(c: Case, user: User, team: readonly TeamMember[]): string {
  const rights =
    c.status === 'PARTIALLY_SETTLED' ? 'can hand it over' : 'can cancel it or hand it over';
  return [
    `The new owner looks after the case from now on, and ${rights}.`,
    oldOwnerWords(c, user, team),
    c.status === 'PENDING' ? '' : 'Every trader and approver of the team can still settle it.',
    approvalsStayWords(c, user),
  ]
    .filter((sentence) => sentence !== '')
    .join(' ');
}

/** What the present owner keeps. Nothing is said while the role is not known. */
function oldOwnerWords(c: Case, user: User, team: readonly TeamMember[]): string {
  if (isOwner(user, c)) {
    return user.role === 'APPROVER'
      ? 'You still can, because you are an approver.'
      : 'You no longer can. You cannot take it back yourself: only the new owner or an approver can hand it back.';
  }
  const role = team.find(({ id }) => id === c.owner.id)?.role;
  if (role === undefined) return '';
  return role === 'APPROVER'
    ? `${c.owner.name} still can, as an approver.`
    : `${c.owner.name} no longer can.`;
}

interface HandoverFieldsProps {
  c: Case;
  user: User;
  team: TeamQuery;
  /** Who is chosen, as long as that person can receive the case. */
  receiver: TeamMember | null;
  onReceiver: (receiver: TeamMember | null) => void;
  error: string | undefined;
  isSending: boolean;
}

/** Who takes the case over, and what that costs. */
export function HandoverFields(props: HandoverFieldsProps) {
  const { c, user, team, receiver, onReceiver, error, isSending } = props;
  const receivers = receiversOf(c, team.data ?? []);
  const isMissing = team.data === undefined;
  const select = useRef<HTMLSelectElement>(null);
  const nobody = useRef<HTMLDivElement>(null);
  const hasAskedAgain = useRef(false);
  useEffect(() => {
    // The button that asked for the team again is gone.
    if (isMissing || !hasAskedAgain.current) return;
    hasAskedAgain.current = false;
    (select.current ?? nobody.current)?.focus();
  }, [isMissing]);
  if (hasNoReceiver(c, team)) {
    return (
      <Notice ref={nobody} tabIndex={-1} kind="warning" title="Nobody can take this case over now">
        {c.approvals.length === 0
          ? 'Your team has no other trader or approver.'
          : `${capitalised(approverNames(c, user))} cannot, because whoever has approved a case cannot become its owner. Your team has nobody else.`}
      </Notice>
    );
  }
  const placeholder = !isMissing
    ? 'Choose a person'
    : team.isError
      ? 'Nobody can be chosen yet'
      : 'Loading your team…';
  return (
    <>
      <Select
        ref={select}
        name="receiver"
        label="New owner"
        hint={
          c.approvals.length > 0 &&
          `Not in the list: ${approverNames(c, user)}. Whoever has approved a case cannot become its owner.`
        }
        error={error}
        value={receiver?.id ?? ''}
        disabled={isSending}
        onChange={({ target }) =>
          onReceiver(receivers.find(({ id }) => id === target.value) ?? null)
        }
      >
        <option value="">{placeholder}</option>
        {receivers.map(({ id, name, role }) => (
          <option key={id} value={id}>
            {`${id === user.id ? 'You' : name} (${roleWords[role]})`}
          </option>
        ))}
      </Select>
      {isMissing && team.isError && (
        <Notice
          kind="danger"
          title="Your team could not be loaded"
          action={
            <Button
              kind="secondary"
              busy={team.isFetching}
              busyText="Loading…"
              onClick={() => {
                hasAskedAgain.current = true;
                void team.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          {failureWords(team.error)}
        </Notice>
      )}
      {receiver && <Price c={c} user={user} receiver={receiver} team={team.data ?? []} />}
    </>
  );
}

interface PriceProps {
  c: Case;
  user: User;
  receiver: TeamMember;
  team: readonly TeamMember[];
}

/** An approver who owns a case that waits can never decide on it. */
function Price({ c, user, receiver, team }: PriceProps) {
  if (c.status !== 'PENDING' || receiver.role !== 'APPROVER') return null;
  const isSelf = receiver.id === user.id;
  const who = isSelf ? 'You' : receiver.name;
  if (c.previousOwners.some(({ id }) => id === receiver.id)) {
    return (
      <p className="text-sm text-quiet">
        {`${who} ${isSelf ? 'have' : 'has'} owned this case before, and so cannot approve or reject it anyway.`}
      </p>
    );
  }
  return (
    // Said anew for each person: a screen reader reads out an alert only when it appears.
    <Notice key={receiver.id} kind="warning">
      <p>{`${who} can then never approve or reject this case. ${decidersWords(c, user, receiver, team)}`}</p>
      {isSelf && (
        <p>
          You can already cancel it or hand it over without owning it, because you are an approver.
        </p>
      )}
    </Notice>
  );
}

/** Who can still approve once this person owns the case, and whether they are enough. */
function decidersWords(
  c: Case,
  user: User,
  receiver: TeamMember,
  team: readonly TeamMember[],
): string {
  const left = team
    .filter(
      (person) =>
        person.role === 'APPROVER' &&
        person.id !== receiver.id &&
        !c.approvals.some(({ by }) => by.id === person.id) &&
        ![...c.previousOwners, c.owner].some(({ id }) => id === person.id),
    )
    .map(({ id, name }) => (id === user.id ? 'you' : name));
  const missing = approvalsMissing(c);
  // Whoever has approved the case can still reject it.
  const decide = c.approvals.length === 0 ? 'approve or reject' : 'approve';
  if (left.length < missing) {
    const who = left.length === 0 ? 'nobody else in your team' : `only ${eitherWords(left)}`;
    const more = missing - left.length === 1 ? 'another one' : 'two more';
    return `After this, ${who} can ${decide} it. Your team then has too few approvers for this case. It waits until the team has ${more}.`;
  }
  const only = left.length === 1 ? 'only ' : '';
  const both =
    missing > 1 ? ` ${left.length === 2 ? 'Both' : 'Two of them'} have to approve it.` : '';
  return `After this, ${only}${eitherWords(left)} can ${decide} it.${both}`;
}

/** "you" begins a sentence like a name does. */
const capitalised = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** Whether the person could take the case over themselves. */
export function mayTakeOver(user: User, c: Case): boolean {
  return user.role === 'APPROVER' && !isOwner(user, c) && !hasApproved(user, c);
}
