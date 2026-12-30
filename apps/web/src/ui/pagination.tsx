import { ButtonLink } from './button';

export interface PaginationProps {
  /** Starts at 1. */
  page: number;
  pageSize: number;
  total: number;
  /** The address of another page, so that Back and a sent link work. */
  hrefOf: (page: number) => string;
}

/** Give `page` to the `Page` around it as its `focusKey` too, so that turning leads to the top. */
export function Pagination({ page, pageSize, total, hrefOf }: PaginationProps) {
  if (total === 0) return null;
  const last = Math.ceil(total / pageSize);
  if (page > last) {
    return (
      <ButtonLink kind="secondary" to={hrefOf(last)}>
        Go to the last page
      </ButtonLink>
    );
  }
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-quiet tabular-nums">{`${from} to ${to} of ${total}`}</p>
      <div className="flex gap-3">
        {page > 1 && (
          <ButtonLink kind="secondary" to={hrefOf(page - 1)} aria-label="Previous page">
            Previous
          </ButtonLink>
        )}
        {page < last && (
          <ButtonLink kind="secondary" to={hrefOf(page + 1)} aria-label="Next page">
            Next
          </ButtonLink>
        )}
      </div>
    </nav>
  );
}
