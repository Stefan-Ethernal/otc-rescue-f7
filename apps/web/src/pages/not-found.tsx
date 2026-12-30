import { HOME } from '../lib/return-to';
import { ButtonLink } from '../ui/button';
import { Page } from '../ui/page';

export function NotFound() {
  return (
    <Page
      title="There is no page at this address"
      lead="The link may be incomplete. Every case can be found in the list of cases."
    >
      <div>
        <ButtonLink to={HOME}>Go to the cases</ButtonLink>
      </div>
    </Page>
  );
}
