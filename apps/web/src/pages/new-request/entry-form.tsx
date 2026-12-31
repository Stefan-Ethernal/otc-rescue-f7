import type { Client, Desk, TradeRequest } from '@otc/contract';
import { type MouseEvent, type ReactNode, type SubmitEvent, useId, useState } from 'react';
import { formatDay, formatMoney } from '../../lib/format';
import { useSession } from '../../lib/session';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Select } from '../../ui/select';
import { readAmount } from '../../lib/amount';
import { emptyDraft, type Entry, tradeOf } from './draft';
import { approvalWords, assetWords, clientLabel, consentWords, sideWords } from './words';

const COMMON_CURRENCIES = 3;
const currencyNames = new Intl.DisplayNames('en-GB', { type: 'currency' });

export interface EntryFormProps {
  /** For a button outside that sends the form. */
  id: string;
  entry: Entry;
  clients: readonly Client[];
  desks: readonly Desk[];
  onChange: (entry: Entry) => void;
  onSearch: (trade: TradeRequest) => void;
  onClear: () => void;
}

export function EntryForm({
  id,
  entry,
  clients,
  desks,
  onChange,
  onSearch,
  onClear,
}: EntryFormProps) {
  const { user } = useSession();
  const [isChecked, setIsChecked] = useState(false);
  const [isAmountChecked, setIsAmountChecked] = useState(false);
  const problems = problemsOf(entry, clients);
  const shown = isChecked ? problems : {};
  const client = clients.find(({ id }) => id === entry.clientId);
  const change = (part: Partial<Entry>) => onChange({ ...entry, ...part });

  const clear = ({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
    onClear();
    setIsChecked(false);
    setIsAmountChecked(false);
    focusField(currentTarget.form, 'clientId'); // the button goes away with what it cleared
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsChecked(true);
    setIsAmountChecked(true);
    const wrong = fields.find((field) => problems[field] !== undefined);
    if (wrong) {
      focusField(event.currentTarget, wrong);
      return;
    }
    const trade = tradeOf(entry);
    if (trade) onSearch(trade);
  };

  return (
    <form id={id} noValidate onSubmit={submit} className="grid gap-5">
      <div className="grid items-start gap-x-8 gap-y-5 md:grid-cols-2">
        <Select
          label="Client"
          name="clientId"
          value={entry.clientId}
          onChange={({ target }) => change({ clientId: target.value })}
          hint={
            <span className="pointer-coarse:hidden">
              Open the list and type the first letters to find a client.
            </span>
          }
          // Without consent there is no point in going on, so that is said at once.
          error={client?.consentValid === false ? problems.clientId : shown.clientId}
        >
          <option value="">Choose a client</option>
          {clients.map((each) => (
            <option key={each.id} value={each.id}>
              {clientLabel(each, clients)}
              {!each.consentValid && ` (consent ended ${formatDay(each.consentExpiresOn)})`}
            </option>
          ))}
        </Select>
        <Choice
          label="Buy or sell"
          name="side"
          words={sideWords}
          value={entry.side}
          error={shown.side}
          onChoose={(side) => change({ side })}
        />
        <div className="md:col-span-2">
          <Choice
            label="Asset"
            name="asset"
            words={assetWords}
            value={entry.asset}
            error={shown.asset}
            onChoose={(asset) => change({ asset })}
          />
        </div>
        <Select
          label="Currency"
          name="currency"
          value={entry.currency}
          onChange={({ target }) => change({ currency: target.value })}
          error={shown.currency}
        >
          <option value="">Choose a currency</option>
          {currenciesOf(desks).map((currency) => (
            <option key={currency} value={currency}>
              {`${currency}, ${currencyNames.of(currency) ?? currency}`}
            </option>
          ))}
        </Select>
        <Field
          label="Amount"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          value={entry.amount}
          onChange={({ target }) => {
            setIsAmountChecked(false); // nobody is corrected in the middle of typing
            change({ amount: target.value });
          }}
          onBlur={() => setIsAmountChecked(isChecked || entry.amount !== '')}
          hint={
            <AmountHint
              entry={entry}
              approval={(amount) => approvalWords(amount, entry.currency, user.role)}
            />
          }
          error={isAmountChecked ? problems.amount : undefined}
          className="scroll-mb-40 tabular-nums" // room for what is said below it
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="max-sm:w-full">
          Find a desk
        </Button>
        {!isEmpty(entry) && (
          <Button kind="quiet" onClick={clear} className="max-sm:w-full">
            Clear all fields
          </Button>
        )}
      </div>
    </form>
  );
}

const fields = [
  'clientId',
  'side',
  'asset',
  'currency',
  'amount',
] as const satisfies (keyof Entry)[];

function focusField(form: HTMLFormElement | null, name: keyof Entry): void {
  const field = form?.querySelector<HTMLElement>(`[name="${name}"]`);
  field?.focus();
  field?.scrollIntoView({ block: 'nearest' }); // the focus scrolls nothing when it was there already
}

function isEmpty(entry: Entry): boolean {
  return fields.every((field) => entry[field] === emptyDraft.entry[field]);
}

/** What keeps the entry from being sent, per field, as sentences. */
function problemsOf(
  entry: Entry,
  clients: readonly Client[],
): Partial<Record<keyof Entry, string>> {
  const client = clients.find(({ id }) => id === entry.clientId);
  const reading = readAmount(entry.amount);
  return {
    ...(!client && { clientId: 'Choose the client whose trade failed.' }),
    ...(client?.consentValid === false && { clientId: consentWords(client) }),
    ...(entry.side === null && { side: 'Choose buy or sell.' }),
    ...(entry.asset === null && { asset: 'Choose the asset.' }),
    ...(entry.currency === '' && { currency: 'Choose the currency.' }),
    ...(!reading.ok && { amount: reading.problem }),
  };
}

/** The currencies of all desks: first those that most desks trade in, the rest by letter. */
function currenciesOf(desks: readonly Desk[]): string[] {
  const all = desks.flatMap(({ currencies }) => currencies);
  const byLetter = [...new Set(all)].toSorted();
  const deskCount = (currency: string) => all.filter((each) => each === currency).length;
  const common = byLetter
    .toSorted((a, b) => deskCount(b) - deskCount(a))
    .slice(0, COMMON_CURRENCIES);
  return [...common, ...byLetter.filter((currency) => !common.includes(currency))];
}

/** How the amount was understood, and whether somebody has to agree to it. */
function AmountHint({ entry, approval }: { entry: Entry; approval: (amount: string) => string }) {
  const reading = readAmount(entry.amount);
  if (!reading.ok) return 'In the currency you chose, for example 600,000.00';
  return (
    <>
      <span className="block text-base font-semibold text-text tabular-nums">
        {formatMoney(reading.amount, entry.currency === '' ? undefined : entry.currency)}
      </span>
      {approval(reading.amount)}
    </>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  name: string;
  words: Record<T, string>;
  value: T | null;
  error: string | undefined;
  onChoose: (value: T) => void;
}

/** A choice of one with every possibility in sight. */
function Choice<T extends string>({ label, name, words, value, error, onChoose }: ChoiceProps<T>) {
  const errorId = useId();
  const options: ReactNode[] = [];
  for (const option in words) {
    options.push(
      <label
        key={option}
        className="flex min-h-11 flex-auto items-center gap-2.5 rounded-lg border border-line-strong bg-surface px-3 py-2 whitespace-nowrap has-checked:border-accent has-checked:bg-accent-soft has-checked:ring-1 has-checked:ring-accent"
      >
        <input
          type="radio"
          name={name}
          value={option}
          checked={value === option}
          onChange={() => onChoose(option)}
          className="size-4 shrink-0 accent-accent"
        />
        {words[option]}
      </label>,
    );
  }
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="min-w-0">
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">{options}</div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
