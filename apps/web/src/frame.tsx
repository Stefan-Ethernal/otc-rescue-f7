import type { Role, User } from '@otc/contract';
import { Component, type ReactNode, Suspense, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { isUnanswered } from './lib/api';
import { waitsFor } from './lib/case-progress';
import { usePendingCases } from './lib/queries';
import { signInAddress } from './lib/return-to';
import { SignedIn, useSession, useSessionState } from './lib/session';
import { failureWords, roleWords, teamName } from './lib/words';
import { Button } from './ui/button';
import { Announcer, Notice } from './ui/notice';
import { Page } from './ui/page';
import { Skeleton } from './ui/skeleton';

interface Place {
  readonly to: string;
  readonly label: string;
  readonly roles: readonly Role[];
  /** The path of its icon, 24 by 24, drawn as a line. */
  readonly icon: string;
}

const places: readonly Place[] = [
  {
    to: '/cases',
    label: 'Cases',
    roles: ['TRADER', 'APPROVER', 'ADMIN'],
    icon: 'M4 6h16M4 12h16M4 18h10',
  },
  {
    to: '/cases/new',
    label: 'New request',
    roles: ['TRADER', 'APPROVER'],
    icon: 'M12 5v14M5 12h14',
  },
  {
    to: '/clients',
    label: 'Clients',
    roles: ['TRADER', 'APPROVER', 'ADMIN'],
    icon: 'M5 20V5h9v15M14 10h5v10M3 20h18M8 9h3M8 13h3',
  },
  { to: '/approvals', label: 'Approvals', roles: ['APPROVER'], icon: 'm5 12.5 4.5 4.5L19 7.5' },
  {
    to: '/import',
    label: 'Import clients',
    roles: ['ADMIN'],
    icon: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  },
];

/** The place of the navigation that an address belongs to: a case belongs to the cases. */
function placeOf(pathname: string): string | undefined {
  const isInside = ({ to }: Place) => pathname === to || pathname.startsWith(`${to}/`);
  return places.findLast(isInside)?.to;
}

/** Around every page, so that its live region outlasts them, also on the way out to signing in. */
export function SessionGate() {
  return (
    <Announcer>
      <KnownSession />
    </Announcer>
  );
}

/** Shows nothing before it is known whether somebody is signed in. */
function KnownSession() {
  const state = useSessionState();
  if (state.status === 'asking')
    return (
      <Alone>
        <Skeleton label="Opening OTC Rescue" />
      </Alone>
    );
  if (state.status === 'unreachable') {
    return (
      <Alone>
        <Page
          title="OTC Rescue cannot be reached"
          lead={`${failureWords(state.error)} Trying again opens the same page.`}
        >
          <div>
            <Button busy={state.isRetrying} busyText="Trying…" onClick={state.retry}>
              Try again
            </Button>
          </div>
        </Page>
      </Alone>
    );
  }
  return <Outlet />;
}

/** A page without the frame. */
function Alone({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-4 py-16 sm:px-6 sm:py-24">
      <img src="/favicon.svg" alt="" className="size-10" />
      {children}
    </main>
  );
}

/** What surrounds every page of someone who is signed in. Anybody else is led to signing in. */
export function Frame() {
  const state = useSessionState();
  const { pathname, search, hash } = useLocation();
  if (state.status !== 'signed-in') {
    // Someone who signed out does not leave the next person at their own place.
    const hasLeft = state.status === 'signed-out' && state.reason === 'left';
    return <Navigate to={signInAddress(hasLeft ? undefined : pathname + search + hash)} replace />;
  }
  return (
    <SignedIn user={state.user}>
      <SkipLink />
      <Header />
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto max-w-6xl px-4 pt-6 pb-32 sm:px-6 lg:pt-10 lg:pb-16"
      >
        <Suspense fallback={<Skeleton label="Loading the page" />}>
          <ErrorBoundary>
            <Outlet key={pathname} />
          </ErrorBoundary>
        </Suspense>
      </main>
    </SignedIn>
  );
}

function SkipLink() {
  return (
    <a
      href="#content"
      onClick={(event) => {
        event.preventDefault(); // the address stays as it is, because people send it around
        document.getElementById('content')?.focus();
      }}
      className="sr-only z-20 rounded-lg bg-accent px-4 py-3 font-medium text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
    >
      Skip to the content
    </a>
  );
}

function Header() {
  const { user, signOut } = useSession();
  const [isLeaving, setIsLeaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const leave = async () => {
    setIsLeaving(true);
    setFailure(null);
    try {
      await signOut();
    } catch (error) {
      setFailure(error);
      setIsLeaving(false);
    }
  };

  // Without an answer nobody knows whether the session is over.
  const isUnconfirmed = isUnanswered(failure);
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-4 py-2 sm:px-6 lg:gap-8">
        <Link to="/cases" className="flex shrink-0 items-center gap-2.5 rounded-lg font-semibold">
          <img src="/favicon.svg" alt="" className="size-9" />
          <span className="max-sm:sr-only">OTC Rescue</span>
        </Link>
        <Navigation role={user.role} />
        <Person user={user} />
        <Button
          kind="secondary"
          busy={isLeaving}
          busyText="Signing out…"
          onClick={() => void leave()}
          className="shrink-0"
        >
          Sign out
        </Button>
      </div>
      {failure !== null && (
        <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
          <Notice
            kind="danger"
            title={isUnconfirmed ? 'Signing out was not confirmed' : 'You are still signed in'}
            action={
              <Button kind="secondary" onClick={() => void leave()}>
                Try again
              </Button>
            }
          >
            {failureWords(failure)}
            {isUnconfirmed && ' Do not leave this computer before it says “You are signed out.”'}
          </Notice>
        </div>
      )}
    </header>
  );
}

function Person({ user }: { user: User }) {
  const team = user.teamId === null ? 'both teams' : teamName(user.teamId);
  return (
    <div className="min-w-0 flex-1 text-sm leading-tight sm:text-right">
      <p className="truncate font-medium">{user.name}</p>
      <p className="mt-0.5 text-quiet">{`${roleWords[user.role]}, ${team}`}</p>
    </div>
  );
}

/** Beside the name at a desk; at the bottom of a phone, where the thumb is. */
function Navigation({ role }: { role: Role }) {
  const { pathname } = useLocation();
  const current = placeOf(pathname);
  return (
    <nav
      aria-label="Main"
      className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-10 max-lg:border-t max-lg:border-line max-lg:bg-surface max-lg:pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex lg:gap-1">
        {places
          .filter(({ roles }) => roles.includes(role))
          .map(({ to, label, icon }) => (
            <li key={to} className="max-lg:flex-1">
              <Link
                to={to}
                aria-current={to === current ? (to === pathname ? 'page' : 'true') : undefined}
                className="relative flex items-center justify-center gap-1 rounded-lg font-medium text-quiet hover:text-text aria-[current]:text-accent max-lg:min-h-16 max-lg:flex-col max-lg:text-xs lg:min-h-10 lg:px-3 lg:aria-[current]:bg-accent-soft"
              >
                {to === current && (
                  <span className="absolute inset-x-3 top-0 border-t-4 border-accent lg:hidden" />
                )}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-6 fill-none stroke-current stroke-2 lg:hidden"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={icon} />
                </svg>
                {label}
                {to === '/approvals' && <WaitingCount />}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}

/** How many cases wait for this approver: `?` when that cannot be loaded, and nothing instead of 0. */
function WaitingCount() {
  const { user } = useSession();
  const { data = [], isLoadingError } = usePendingCases();
  const count = data.filter((each) => waitsFor(user, each)).length;
  if (count === 0 && !isLoadingError) return null;
  return (
    <>
      {' ' /* between the words of the link's name; it takes no room on the screen */}
      <span className="rounded-full bg-accent px-1.5 text-xs leading-5 font-semibold text-on-accent tabular-nums max-lg:absolute max-lg:top-1.5 max-lg:left-1/2 max-lg:ml-1.5">
        {isLoadingError ? <span aria-hidden="true">?</span> : `${count} `}
        <span className="sr-only">
          {isLoadingError ? 'number of cases not known' : 'waiting for your decision'}
        </span>
      </span>
    </>
  );
}

/** Keeps a mistake in one page from emptying the screen. Each navigation gives the page a new try. */
export function ErrorBoundary({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  return <Boundary resetKey={key}>{children}</Boundary>;
}

interface BoundaryProps {
  readonly resetKey: string;
  readonly children: ReactNode;
}

class Boundary extends Component<BoundaryProps, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }

  override componentDidUpdate(before: BoundaryProps, { hasFailed }: { hasFailed: boolean }): void {
    // Only a failure from before the navigation: the new page may have failed in this very update.
    // oxlint-disable-next-line react/no-did-update-set-state -- it runs once per navigation, and `getDerivedStateFromProps` would also undo a failure of the new page
    if (hasFailed && before.resetKey !== this.props.resetKey) this.setState({ hasFailed: false });
  }

  override render(): ReactNode {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Page
          title="This page has stopped working"
          lead="Reload it to go on. What you had typed here and not sent is lost."
        >
          <div>
            <Button onClick={() => window.location.reload()}>Reload the page</Button>
          </div>
        </Page>
      </div>
    );
  }
}
