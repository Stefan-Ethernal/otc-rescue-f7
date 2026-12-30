import type { User } from '@otc/contract';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router';
import { z } from 'zod';
import { isNotSignedIn, isUnanswered, onNotSignedIn, request } from './api';
import { createQueryClient } from './queries';
import { userShape } from './shapes';

/** Why nobody is signed in: not yet, the session ended under a person, or they signed out. */
export type SignedOutReason = 'not-yet' | 'ended' | 'left';

type Answer =
  /** `isLeaving`: they asked to sign out, and whether that arrived is unknown. */
  | { readonly user: User; readonly isLeaving?: boolean }
  | { readonly user: null; readonly reason: SignedOutReason };

export type SessionState =
  | { readonly status: 'asking' }
  | {
      readonly status: 'unreachable';
      readonly error: Error;
      readonly isRetrying: boolean;
      readonly retry: () => void;
    }
  | { readonly status: 'signed-out'; readonly reason: SignedOutReason }
  | { readonly status: 'signed-in'; readonly user: User };

interface SessionActions {
  readonly state: SessionState;
  readonly signIn: (email: string, password: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
}

const SessionActionsContext = createContext<SessionActions | null>(null);
const SignedInContext = createContext<{ user: User; signOut: () => Promise<void> } | null>(null);

const SESSION = '/api/session';
const sessionKey = ['session'];

/** A session can end by time while nobody touches the page. */
const ASK_AGAIN_MS = 60_000;

/** Tells the other tabs `signed-in` or `signed-out`, never who. */
const TABS = 'otc-rescue-session';

async function askForSession(client: QueryClient, onLeft: () => void): Promise<Answer> {
  try {
    return { user: await request(SESSION, userShape) };
  } catch (error) {
    if (!isNotSignedIn(error)) throw error;
    const last = client.getQueryData<Answer>(sessionKey);
    if (!last) return { user: null, reason: 'not-yet' };
    if (!last.user) return last;
    if (!last.isLeaving) return { user: null, reason: 'ended' };
    onLeft();
    return { user: null, reason: 'left' };
  }
}

/**
 * Knows who is signed in. Tabs share one session, so it asks again whenever the answer may have
 * changed elsewhere: every minute, on a new path, when the tab gets the focus, and when a request was
 * refused. Signing in and out is told to the other tabs at once.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  // The session has a cache of its own, because what a person loaded goes when the person does.
  const [client] = useState(() => new QueryClient());
  const otherTabs = useRef<BroadcastChannel>(null);
  const tellSignedOut = useCallback(() => otherTabs.current?.postMessage('signed-out'), []);
  const { data, error, isFetching, refetch } = useQuery(
    {
      queryKey: sessionKey,
      queryFn: () => askForSession(client, tellSignedOut),
      networkMode: 'always',
      retry: false,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchInterval: ASK_AGAIN_MS,
      refetchIntervalInBackground: true,
    },
    client,
  );
  const ask = useCallback(() => void refetch({ cancelRefetch: false }), [refetch]);

  const { pathname } = useLocation();
  useEffect(ask, [ask, pathname]);

  useEffect(() => onNotSignedIn(ask), [ask]);

  const settle = useCallback(
    async (answer: Answer) => {
      // An answer that is still on its way is about the session before this one.
      await client.cancelQueries({ queryKey: sessionKey });
      client.setQueryData<Answer>(sessionKey, answer);
    },
    [client],
  );
  /** By the time a sign-out has failed, the session may be over or another person's. */
  const markLeaving = useCallback(
    (userId: string | undefined) => {
      client.setQueryData<Answer>(sessionKey, (current) =>
        current?.user && current.user.id === userId ? { ...current, isLeaving: true } : current,
      );
    },
    [client],
  );
  /** Whether the session that this person wanted to leave has been replaced by another since. */
  const isReplaced = useCallback(
    (userId: string | undefined) => {
      const current = client.getQueryData<Answer>(sessionKey);
      return !current || (current.user !== null && current.user.id !== userId);
    },
    [client],
  );
  const forget = useCallback(() => void client.resetQueries({ queryKey: sessionKey }), [client]);

  useEffect(() => {
    const channel = new BroadcastChannel(TABS);
    channel.onmessage = ({ data: news }: MessageEvent<unknown>) => {
      if (news === 'signed-out') void settle({ user: null, reason: 'left' });
      if (news === 'signed-in') forget();
    };
    otherTabs.current = channel;
    return () => channel.close();
  }, [forget, settle]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && ask();
    // The browser kept the page as it was left, and it may be another person's by now.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) forget();
    };
    window.addEventListener('focus', ask);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', ask);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ask, forget]);

  const actions = useMemo<SessionActions>(() => {
    return {
      state: stateOf(data, error, isFetching, ask),
      signIn: async (email, password) => {
        const json = { email, password };
        await settle({ user: await request(SESSION, userShape, { method: 'POST', json }) });
        otherTabs.current?.postMessage('signed-in');
      },
      signOut: async () => {
        try {
          await request(SESSION, z.undefined(), { method: 'DELETE' });
        } catch (failure) {
          if (isUnanswered(failure)) markLeaving(data?.user?.id);
          if (!isNotSignedIn(failure)) throw failure;
          if (isReplaced(data?.user?.id)) {
            ask();
            return;
          }
        }
        await settle({ user: null, reason: 'left' });
        tellSignedOut();
      },
    };
  }, [ask, data, error, isFetching, isReplaced, markLeaving, settle, tellSignedOut]);

  return <SessionActionsContext value={actions}>{children}</SessionActionsContext>;
}

/** The last known answer counts, even when asking again has failed since. */
function stateOf(
  answer: Answer | undefined,
  error: Error | null,
  isRetrying: boolean,
  retry: () => void,
): SessionState {
  if (answer?.user) return { status: 'signed-in', user: answer.user };
  if (answer) return { status: 'signed-out', reason: answer.reason };
  if (error) return { status: 'unreachable', error, isRetrying, retry };
  return { status: 'asking' };
}

function useSessionActions(): SessionActions {
  const actions = useContext(SessionActionsContext);
  if (!actions) throw new Error('There is no SessionProvider around this component');
  return actions;
}

export function useSessionState(): SessionState {
  return useSessionActions().state;
}

/** For the page of signing in, where there may be no user yet. */
export function useSignIn(): {
  user: User | null;
  reason: SignedOutReason | null;
  signIn: (email: string, password: string) => Promise<void>;
} {
  const { state, signIn } = useSessionActions();
  return {
    user: state.status === 'signed-in' ? state.user : null,
    reason: state.status === 'signed-out' ? state.reason : null,
    signIn,
  };
}

/** Gives the user, and a query cache that no other person ever sees, to everything inside. */
export function SignedIn({ user, children }: { user: User; children: ReactNode }) {
  return (
    <OwnCache key={user.id}>
      <SignedInUser user={user}>{children}</SignedInUser>
    </OwnCache>
  );
}

function OwnCache({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function SignedInUser({ user, children }: { user: User; children: ReactNode }) {
  const { signOut } = useSessionActions();
  const session = useMemo(() => ({ user, signOut }), [user, signOut]);
  return <SignedInContext value={session}>{children}</SignedInContext>;
}

/** The person at the screen. Every page inside the frame has one. */
export function useSession(): { user: User; signOut: () => Promise<void> } {
  const session = useContext(SignedInContext);
  if (!session) throw new Error('useSession is only for pages of someone who is signed in');
  return session;
}
