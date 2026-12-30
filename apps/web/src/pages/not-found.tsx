import { HOME } from '../lib/return-to';
import { useSession } from '../lib/session';
import { ButtonLink } from '../ui/button';
import { Page } from '../ui/page';

export function NotFound() {
  const { user } = useSession();
  const cases = user.role === 'ADMIN' ? 'Every case is' : 'The cases of your team are';
  return (
    <Page
      title="There is no page at this address"
      lead={`The link may be incomplete. ${cases} in the list of cases.`}
    >
      <div>
        <ButtonLink to={HOME}>Go to the cases</ButtonLink>
      </div>
    </Page>
  );
}
