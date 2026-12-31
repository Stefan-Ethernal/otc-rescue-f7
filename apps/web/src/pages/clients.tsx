import type { Client } from '@otc/contract';
import { type ReactNode, useRef, useState } from 'react';
import { formatDay } from '../lib/format';
import { useClients } from '../lib/queries';
import { searchable, umlautAdvice } from '../lib/search';
import { useSession } from '../lib/session';
import { failureWords, jurisdictionName, teamName } from '../lib/words';
import { Button, ButtonLink } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import { Notice } from '../ui/notice';
import { Page } from '../ui/page';
import { Skeleton } from '../ui/skeleton';

export default function Clients() {
  const isAdministrator = useSession().user.role === 'ADMIN';
  if (isAdministrator) {
    return (
      <Page
        title="Clients"
        lead="The clients of both teams. A team can make requests for a client through the last day of the client’s consent. To add clients or to renew a consent, import a file."
        actions={<ButtonLink to="/import">Import clients</ButtonLink>}
      >
        <LoadedClients />
      </Page>
    );
  }
  return (
    <Page
      title="Clients"
      lead="The clients of your team. You can make requests for a client through the last day of the client’s consent. After that, an administrator has to renew the consent first."
    >
      <LoadedClients />
    </Page>
  );
}

function LoadedClients() {
  const { data: clients, error, isFetching, refetch } = useClients();
  const failure = error && (
    <Notice
      kind="danger"
      title={clients ? 'This list may be out of date' : 'The clients could not be loaded'}
      action={
        <Button
          kind="secondary"
          busy={isFetching}
          busyText="Trying…"
          onClick={() => void refetch()}
        >
          Try again
        </Button>
      }
    >
      {failureWords(error)}
    </Notice>
  );
  if (!clients) return failure ?? <Skeleton label="Loading the clients" lines={6} />;
  return (
    <>
      {failure}
      {clients.length === 0 ? <NoClients /> : <SearchableClients clients={clients} />}
    </>
  );
}

function NoClients() {
  const isAdministrator = useSession().user.role === 'ADMIN';
  return isAdministrator ? (
    <EmptyState title="There are no clients yet">
      Import a file with clients, and both teams find theirs here.
    </EmptyState>
  ) : (
    <EmptyState title="Your team has no clients yet">
      Ask an administrator to import them. You need a client to make a request.
    </EmptyState>
  );
}

function SearchableClients({ clients }: { clients: readonly Client[] }) {
  // Only an administrator sees the ids, and needs them for a file.
  const searchesIds = useSession().user.role === 'ADMIN';
  const [search, setSearch] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const typed = search.trim().toLocaleLowerCase('en');
  const wanted = searchable(search);
  const found = clients.filter(({ id, name }) =>
    (searchesIds ? [name, id] : [name]).some(
      (text) =>
        text.toLocaleLowerCase('en').includes(typed) ||
        // Marks alone leave nothing to look for, and every name would contain that
        (wanted !== '' && searchable(text).includes(wanted)),
    ),
  );

  const clear = () => {
    setSearch('');
    field.current?.focus();
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="w-full max-w-sm">
          <Field
            ref={field}
            type="search"
            label={searchesIds ? 'Search by client name or id' : 'Search by client name'}
            autoComplete="off"
            value={search}
            onChange={({ target }) => setSearch(target.value)}
          />
        </div>
        <output className="text-sm text-quiet">
          {typed === ''
            ? summaryOf(clients)
            : `${found.length} of ${countOf(clients.length, 'client')}`}
        </output>
      </div>
      {found.length > 0 ? (
        <ClientTable clients={found} />
      ) : (
        <EmptyState
          title={`No client has “${search.trim()}” in the name${searchesIds ? ' or id' : ''}`}
          action={
            <Button kind="secondary" onClick={clear}>
              Clear the search
            </Button>
          }
        >
          {`Check the spelling, or search for a part of it.${umlautAdvice(search)}`}
        </EmptyState>
      )}
    </div>
  );
}

function countOf(count: number, noun: string): string {
  return `${count.toLocaleString('en-GB')} ${noun}${count === 1 ? '' : 's'}`;
}

function summaryOf(clients: readonly Client[]): string {
  const expired = clients.filter(({ consentValid }) => !consentValid).length;
  const all = countOf(clients.length, 'client');
  return expired === 0 ? all : `${all}, ${expired.toLocaleString('en-GB')} with expired consent`;
}

/** A table where there is room, and a card for each client on a phone. */
function ClientTable({ clients }: { clients: readonly Client[] }) {
  const isAdministrator = useSession().user.role === 'ADMIN';
  return (
    <table className="w-full text-left max-md:block md:overflow-hidden md:rounded-xl md:bg-surface md:outline md:outline-line">
      <thead className="text-sm text-quiet max-md:hidden">
        <tr>
          <HeaderCell>Client</HeaderCell>
          <HeaderCell>Jurisdiction</HeaderCell>
          <HeaderCell>Last day of consent</HeaderCell>
          {isAdministrator ? (
            <>
              <HeaderCell>Team</HeaderCell>
              <HeaderCell>Id for imports</HeaderCell>
            </>
          ) : (
            <HeaderCell>Request</HeaderCell>
          )}
        </tr>
      </thead>
      <tbody className="max-md:grid max-md:gap-3">
        {clients.map((client) => (
          <tr
            key={client.id}
            className="border-line max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:rounded-xl max-md:border max-md:bg-surface max-md:p-4 md:border-t"
          >
            <th
              scope="row"
              className="font-semibold wrap-anywhere max-md:col-span-2 md:px-5 md:py-3"
            >
              {client.name}
            </th>
            <Cell label="Jurisdiction">{jurisdictionWords(client.jurisdiction)}</Cell>
            <Cell label="Last day of consent">
              <Consent client={client} />
            </Cell>
            {isAdministrator ? (
              <>
                <Cell label="Team">{teamName(client.teamId)}</Cell>
                {/* No name can stand for it here: a file changes the client whose id it gives. */}
                <Cell label="Id for imports">{client.id}</Cell>
              </>
            ) : (
              <td className="max-md:col-span-2 md:px-5 md:py-2">
                <RequestFor client={client} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function HeaderCell({ children }: { children: ReactNode }) {
  return (
    <th scope="col" className="px-5 py-3 font-medium">
      {children}
    </th>
  );
}

/** Its label stands in it on a phone, where the header line is missing. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className="min-w-0 wrap-anywhere md:px-5 md:py-3">
      <span className="block text-sm text-quiet md:hidden">{label} </span>
      {children}
    </td>
  );
}

function jurisdictionWords(code: string): string {
  const name = jurisdictionName(code);
  return name === code ? code : `${name} (${code})`;
}

function Consent({ client: { consentExpiresOn, consentValid } }: { client: Client }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="tabular-nums md:min-w-24">{formatDay(consentExpiresOn)}</span>
      {!consentValid && (
        <span className="rounded-md bg-rejected-soft px-2 py-0.5 text-sm font-medium text-rejected">
          Expired
        </span>
      )}
    </span>
  );
}

function RequestFor({ client: { id, name, consentValid } }: { client: Client }) {
  if (!consentValid) return <span className="text-sm text-quiet">No new request possible</span>;
  return (
    <ButtonLink
      kind="secondary"
      to={{ pathname: '/cases/new', search: new URLSearchParams({ clientId: id }).toString() }}
      aria-label={`New request for ${name}`}
      className="max-md:w-full"
    >
      New request
    </ButtonLink>
  );
}
