/** Groups the digits as text, because a large amount loses digits as a number. */
export function formatMoney(amount: string, currency?: string): string {
  const [whole = '', hundredths] = amount.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  const number = hundredths === undefined ? grouped : `${grouped}.${hundredths}`;
  return currency === undefined ? number : `${number} ${currency}`;
}

/** A moment in the time of the person's device, with its zone: `10 Mar 2027, 10:00 CET`. */
export function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

/** A day of the calendar, `YYYY-MM-DD`, which is the same day everywhere: `10 Mar 2027`. */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
