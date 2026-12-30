import type { Client, Desk, EligibleDesk, TradeRequest } from '@otc/contract';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ApiFailure, deskReasons, isRefusal } from '../lib/api';
import { useClients, useDesks } from '../lib/queries';
import { useSession } from '../lib/session';
import { failureWords } from '../lib/words';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';
import { Page } from '../ui/page';
import { Skeleton } from '../ui/skeleton';
import { ConfirmStep } from './new-request/confirmation';
import { DeskChoice, Reasons, type Search } from './new-request/desk-choice';
import {
  type Confirmation,
  deleteDraft,
  type Draft,
  draftAfterFailure,
  emptyDraft,
  type Entry,
  readDraft,
  tradeOf,
  writeDraft,
} from './new-request/draft';
import { EntryForm } from './new-request/entry-form';
import { newRequestId } from './new-request/request-id';
import { Step } from './new-request/step';
import { clientLabel } from './new-request/words';

const HERE = '/cases/new';
const ENTRY_FORM = 'new-request-entry';

/** What takes the focus when it appears. Nothing does before the person has gone on. */
type FocusPlace = 'entry' | 'desks' | 'confirmation' | 'refusal';

interface Refused {
  readonly confirmation: Confirmation;
  readonly error: unknown;
}

/** From the entry over the desks to a case. The draft outlasts a reload and the end of a session. */
export default function NewRequest() {
  const { user } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const clients = useClients();
  const desks = useDesks();
  const [draft, setDraft] = useState(() => readDraft(user.id));
  const [search, setSearch] = useState<Search | null>(null);
  const [isUnclear, setIsUnclear] = useState(draft.confirmation?.isOutstanding ?? false);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [focusPlace, setFocusPlace] = useState<FocusPlace | null>(null);
  const [isLinkUnknown, setIsLinkUnknown] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const { entry, confirmation } = draft;

  // This page stays until the page of the new case has loaded. Back, or the link to a new request,
  // comes here again during that time.
  const startEmpty = () => {
    setDraft(emptyDraft);
    setSearch(null);
    setIsUnclear(false);
    setIsFinished(false);
  };
  const { key } = useLocation();
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    if (isFinished) startEmpty();
  }
  const onBack = useEffectEvent(startEmpty); // to the same entry, whose key is the same
  useEffect(() => {
    if (!isFinished) return undefined;
    const goneBack = () => onBack();
    window.addEventListener('popstate', goneBack);
    return () => window.removeEventListener('popstate', goneBack);
  }, [isFinished]);

  const keep = (next: Draft) => {
    writeDraft(user.id, next);
    setDraft(next);
  };
  const isOpen = confirmation?.isOutstanding ?? false;
  const linked = useLinkedClient(clients.data !== undefined && !isOpen, (clientId) => {
    const isKnown = clients.data?.some(({ id }) => id === clientId) ?? false;
    setIsLinkUnknown(!isKnown);
    if (isKnown && clientId !== entry.clientId) {
      keep({ ...emptyDraft, entry: { ...emptyDraft.entry, clientId } });
    }
  });

  const startSearch = (trade: TradeRequest | null) => {
    setSearch(trade && { trade, startedAt: performance.now() });
    setRefused(null);
    setFocusPlace(trade ? 'desks' : 'entry');
  };
  const changeEntry = (next: Entry) => {
    setIsLinkUnknown(false);
    keep({ entry: next, confirmation: null });
    setSearch(null);
  };
  const choose = (trade: TradeRequest, clientName: string, desk: EligibleDesk) => {
    const requestId = newRequestId();
    keep({ entry, confirmation: { trade, clientName, desk, requestId, isOutstanding: false } });
    setFocusPlace('confirmation');
  };
  const goBack = () => {
    keep({ entry, confirmation: null });
    startSearch(tradeOf(entry));
  };
  const startAnew = () => {
    keep({ entry, confirmation: null });
    setIsUnclear(false);
    setSearch(null);
    setFocusPlace('entry');
  };
  const finish = (caseId: string) => {
    deleteDraft(user.id);
    setIsFinished(true);
    void navigate(`/cases/${caseId}`, { state: { justCreated: true } });
  };
  const fail = (sent: Confirmation, error: unknown) => {
    keep(draftAfterFailure({ entry, confirmation: sent }, error));
    setIsUnclear(!isRefusal(error));
    if (!isRefusal(error)) return;
    setRefused({ confirmation: sent, error });
    setSearch(null);
    setFocusPlace('refusal');
    linked.forget();
    void queryClient.invalidateQueries({ queryKey: ['clients'] }); // a consent may have ended
  };

  if (confirmation && (isOpen || !linked.isWaiting)) {
    const sent = { ...confirmation, isOutstanding: true };
    return (
      <RequestPage lead={isUnclear ? leads.unclear : leads.confirming}>
        <ConfirmStep
          key={confirmation.requestId}
          confirmation={confirmation}
          client={clients.data?.find(({ id }) => id === confirmation.trade.clientId)}
          desk={desks.data?.find(({ id }) => id === confirmation.desk.deskId)}
          isUnclear={isUnclear}
          takesFocus={focusPlace === 'confirmation'}
          onSending={() => keep({ entry, confirmation: sent })}
          onCreated={finish}
          onFailed={(error) => fail(sent, error)}
          onBack={goBack}
          onStartAnew={startAnew}
        />
      </RequestPage>
    );
  }
  if (!clients.data || !desks.data) {
    return (
      <RequestPage>
        <Loading clients={clients} desks={desks} />
      </RequestPage>
    );
  }
  if (linked.isWaiting) return <RequestPage />;

  const client = clients.data.find(({ id }) => id === search?.trade.clientId);
  return (
    <RequestPage>
      {refused && <RefusalNotice {...refused} clients={clients.data} desks={desks.data} />}
      {isLinkUnknown && (
        <Notice kind="info">
          The link names a client that is not among the clients of your team. Choose a client below.
        </Notice>
      )}
      <Step title="1. Enter the trade" takesFocus={focusPlace === 'entry'}>
        <EntryForm
          id={ENTRY_FORM}
          entry={entry}
          clients={clients.data}
          desks={desks.data}
          onChange={changeEntry}
          onSearch={startSearch}
          onClear={() => changeEntry(emptyDraft.entry)}
        />
      </Step>
      {search && client && (
        <DeskChoice
          key={search.startedAt}
          search={search}
          client={client}
          clients={clients.data}
          desks={desks.data}
          takesFocus={focusPlace === 'desks'}
          onChoose={(desk) => choose(search.trade, clientLabel(client, clients.data), desk)}
        />
      )}
    </RequestPage>
  );
}

const leads = {
  entering:
    'Find another desk for a trade that failed at our own firm. The request becomes a case when you confirm it in the last step. Before that, nothing is created.',
  confirming: 'The request becomes a case when you confirm it.',
  unclear: 'Your confirmation was sent, but no clear answer came back.',
};

function RequestPage({ lead = leads.entering, children }: { lead?: string; children?: ReactNode }) {
  return (
    <Page title="New request" lead={lead}>
      {children}
    </Page>
  );
}

interface LinkedClient {
  /** The address names a client that has not been looked at yet. */
  readonly isWaiting: boolean;
  readonly forget: () => void;
}

/**
 * Hands over the client that `?clientId=` names, once, and then removes it from the address: otherwise
 * a reload would undo a later choice. An open question is settled first.
 */
function useLinkedClient(isReady: boolean, onLinked: (clientId: string) => void): LinkedClient {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const clientId = query.get('clientId');
  const isWaiting = clientId !== null;
  const { key } = useLocation();
  const forgottenKey = useRef<string>(null);
  const forget = () => {
    forgottenKey.current = key;
    void navigate(HERE, { replace: true });
  };

  const handOver = useEffectEvent(() => {
    // The address changes a moment after `forget`, and the link must not count in between.
    if (clientId === null || forgottenKey.current === key) return;
    onLinked(clientId);
    forget();
  });
  useEffect(() => {
    if (isWaiting && isReady) handOver();
  }, [isWaiting, isReady]);

  return { isWaiting, forget };
}

interface LoadingProps {
  clients: UseQueryResult<Client[]>;
  desks: UseQueryResult<Desk[]>;
}

function Loading({ clients, desks }: LoadingProps) {
  const failed = [clients, desks].find(({ data, error }) => !data && error);
  if (!failed) return <Skeleton label="Loading the clients and the desks" lines={5} />;
  const retry = () => {
    for (const { data, refetch } of [clients, desks]) if (!data) void refetch();
  };
  return (
    <Notice
      kind="danger"
      title={
        failed === clients ? 'The clients could not be loaded' : 'The desks could not be loaded'
      }
      action={
        <Button kind="secondary" busy={failed.isFetching} busyText="Trying…" onClick={retry}>
          Try again
        </Button>
      }
    >
      {`${failureWords(failed.error)} What you entered is kept.`}
    </Notice>
  );
}

interface RefusalNoticeProps extends Refused {
  clients: readonly Client[];
  desks: readonly Desk[];
}

/** Why the confirmed request did not become a case. */
function RefusalNotice({ confirmation, error, clients, desks }: RefusalNoticeProps) {
  const { trade, desk, clientName } = confirmation;
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    notice.current?.focus();
  }, []);

  const client = clients.find(({ id }) => id === trade.clientId);
  const reasons = deskReasons(error);
  const isDeskRefusal = client !== undefined && reasons.length > 0;
  const isConsentOver = error instanceof ApiFailure && error.code === 'CONSENT_EXPIRED';
  return (
    <Notice
      ref={notice}
      tabIndex={-1}
      kind="warning"
      title="No case was created"
      action={
        isDeskRefusal && (
          <Button kind="secondary" type="submit" form={ENTRY_FORM}>
            Search again
          </Button>
        )
      }
    >
      {isDeskRefusal ? (
        <div className="grid gap-2">
          <p>{`${desk.deskName} can no longer take this trade:`}</p>
          <Reasons
            deskId={desk.deskId}
            reasons={reasons}
            desks={desks}
            currency={trade.currency}
            client={client}
          />
          <p>Your entry is kept. Search again to see which desks can take it now.</p>
        </div>
      ) : isConsentOver ? (
        `The consent of ${clientName} is not valid any more, so nothing can be requested for this client. Your entry is kept.`
      ) : (
        `${failureWords(error)} Your entry is kept.`
      )}
    </Notice>
  );
}
