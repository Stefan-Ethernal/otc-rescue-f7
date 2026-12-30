import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { useNavigationType } from 'react-router';

/** Whether the document has shown a page before this one. */
let hasShownPage = false;

/**
 * Names the document, and after a navigation moves the focus to the heading, so that a screen reader
 * says where one is. A new `focusKey` does so on the same page. The returned reference belongs on an
 * `h1` with `tabIndex={-1}`.
 */
export function usePageTitle(title: string, focusKey?: string | number): Ref<HTMLHeadingElement> {
  const heading = useRef<HTMLHeadingElement>(null);
  // After Back the browser puts the page where it was, so the heading must not pull it up.
  const isBack = useNavigationType() === 'POP';
  const preventScroll = useRef(isBack);
  const lastFocusKey = useRef(focusKey);

  useEffect(() => {
    document.title = `${title} · OTC Rescue`;
  }, [title]);

  useEffect(() => {
    // The first page starts at its top, where the link past the navigation is.
    if (hasShownPage) heading.current?.focus({ preventScroll: preventScroll.current });
    hasShownPage = true;
  }, []);

  useEffect(() => {
    if (lastFocusKey.current === focusKey) return;
    lastFocusKey.current = focusKey;
    // Someone who types into a filter, which leads to another page, goes on typing.
    if (document.activeElement?.matches('input, select, textarea')) return;
    heading.current?.focus({ preventScroll: isBack });
  }, [focusKey, isBack]);

  return heading;
}

export interface PageProps {
  title: string;
  /** One or two sentences: what the page is for. */
  lead?: ReactNode;
  /** Buttons that belong to the whole page. */
  actions?: ReactNode;
  /**
   * Leads back to the heading when it changes, like the number of the page of a list, unless the
   * person is in a field.
   */
  focusKey?: string | number;
  children?: ReactNode;
}

/** The frame of every page: its heading, and what is below it. Show it while data loads, too. */
export function Page({ title, lead, actions, focusKey, children }: PageProps) {
  const heading = usePageTitle(title, focusKey);
  return (
    <div className="grid gap-6 md:gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight break-words md:text-3xl"
          >
            {title}
          </h1>
          {lead && <div className="mt-2 max-w-prose text-quiet">{lead}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** A part of a page on a ground of its own, with a heading where it needs one. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:p-6">
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
