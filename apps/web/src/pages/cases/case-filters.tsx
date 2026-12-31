import type { CaseStatus, Desk } from '@otc/contract';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { statusWords } from '../../lib/words';
import { Field } from '../../ui/field';
import { Select } from '../../ui/select';
import { addressOf, type CaseList, readList, readStatus, searchText } from './list-address';

/** Marks an entry of the history that the search box has written. */
const TYPED = 'typed';

const OPEN: readonly CaseStatus[] = ['PENDING', 'APPROVED', 'PARTIALLY_SETTLED'];
const FINISHED: readonly CaseStatus[] = ['SETTLED', 'REJECTED', 'CANCELLED'];

export interface CaseFiltersProps {
  list: CaseList;
  /** `undefined` until they are loaded. */
  desks: readonly Desk[] | undefined;
  /** Whether the reader is somebody who can own a case. */
  canOwn: boolean;
}

/** Narrows the list by changing the address. */
export function CaseFilters({ list, desks, canOwn }: CaseFiltersProps) {
  const id = useId();
  const navigate = useNavigate();
  const narrow = (change: Partial<CaseList>) =>
    void navigate(addressOf({ ...currentList(), ...change, page: 1 }));

  return (
    <search
      aria-label="Narrow the list"
      className="grid items-end gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 sm:gap-4 sm:p-5 lg:grid-cols-[2fr_1fr_1fr]"
    >
      <div className="sm:max-lg:col-span-2">
        <SearchBox q={list.q} />
      </div>
      <Select
        label="Status"
        value={list.status ?? ''}
        onChange={({ target }) => narrow({ status: readStatus(target.value) })}
      >
        <option value="">Every status</option>
        <optgroup label="Still open">
          <StatusOptions of={OPEN} />
        </optgroup>
        <optgroup label="Finished">
          <StatusOptions of={FINISHED} />
        </optgroup>
      </Select>
      <Select
        label="Desk"
        value={list.deskId ?? ''}
        onChange={({ target }) => narrow({ deskId: target.value || undefined })}
      >
        <option value="">Every desk</option>
        {!desks && list.deskId && <option value={list.deskId}>Name not loaded</option>}
        {desks?.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
      {canOwn && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 justify-self-start font-medium sm:col-span-full">
          <input
            type="checkbox"
            className="size-5 shrink-0 cursor-pointer accent-accent"
            checked={list.mine}
            onChange={({ target }) => narrow({ mine: target.checked })}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-hint`}
          />
          <span>
            <span id={`${id}-label`}>Only my cases</span>
            <span id={`${id}-hint`} className="block text-sm font-normal text-quiet">
              Those that you own now, without those that you have handed over
            </span>
          </span>
        </label>
      )}
    </search>
  );
}

function StatusOptions({ of: statuses }: { of: readonly CaseStatus[] }) {
  return statuses.map((status) => (
    <option key={status} value={status}>
      {status === 'APPROVED' ? 'Approved, waiting to be settled' : statusWords[status]}
    </option>
  ));
}

/**
 * Keeps its own text while somebody types, because the page follows the address a little later, and
 * letters would get lost meanwhile. Any other change of the address is taken over.
 */
function SearchBox({ q }: { q: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { key } = location;
  const isTyped = useNavigationType() !== 'POP' && location.state === TYPED;
  const [text, setText] = useState(q);
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    if (!isTyped) setText(q);
  }

  // Back leads to what was there before the typing, not to every letter.
  const isTyping = useRef(false);
  useEffect(() => {
    if (!isTyped) isTyping.current = false;
  }, [key, isTyped]);

  const type = (typed: string) => {
    setText(typed);
    const now = currentList();
    const next = { ...now, q: searchText(typed), page: 1 };
    if (next.q === now.q) return;
    void navigate(addressOf(next), { state: TYPED, replace: isTyping.current });
    isTyping.current = true;
  };

  return (
    <Field
      type="search"
      label="Search by case number or client"
      autoComplete="off"
      spellCheck={false}
      value={text}
      onChange={({ target }) => type(target.value)}
      onBlur={() => (isTyping.current = false)}
    />
  );
}

/** The address of this moment, which the page may not show yet. */
function currentList(): CaseList {
  return readList(window.location.search);
}
