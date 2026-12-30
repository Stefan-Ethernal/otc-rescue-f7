import type { Role } from '@otc/contract';
import { HOME } from '../lib/return-to';
import { useSession } from '../lib/session';
import { roleWords } from '../lib/words';
import { ButtonLink } from '../ui/button';
import { Page } from '../ui/page';

/** Says who may do what the page is for: `Only approvers may approve or reject requests.` */
export function NotAllowed({ roles, may }: { roles: readonly Role[]; may: string }) {
  const { user } = useSession();
  const who = roles.map((role) => `${roleWords[role].toLowerCase()}s`).join(' and ');
  return (
    <Page
      title="This page is not for your role"
      lead={`Only ${who} may ${may}. You are signed in as ${user.name}, ${roleWords[user.role].toLowerCase()}.`}
    >
      <div>
        <ButtonLink to={HOME}>Go to the cases</ButtonLink>
      </div>
    </Page>
  );
}
