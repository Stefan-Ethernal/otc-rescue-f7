export interface Named {
  readonly id: string;
  readonly name: string;
}

const english = new Intl.Collator('en');

/** Orders by name as a dictionary does, and equal names by id. */
export function byName(a: Named, b: Named): number {
  return english.compare(a.name, b.name) || compareIds(a.id, b.id);
}

function compareIds(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
