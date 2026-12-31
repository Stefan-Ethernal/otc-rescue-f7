import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export interface DialogProps {
  open: boolean;
  title: string;
  /** Asked for by Escape. The dialog closes when `open` turns false. */
  onClose: () => void;
  /** While something is being sent, Escape does nothing. */
  busy?: boolean;
  /** The buttons at the end: the way out first, then what the dialog is for. */
  actions?: ReactNode;
  children: ReactNode;
}

const FIELDS = 'input, select, textarea';
const CONTROLS = `${FIELDS}, button, [tabindex="0"]`;

/**
 * Asks something before going on. What is inside starts anew each time it opens, and afterwards the
 * focus is back where it was. Its title and its buttons stay in view, and what is between them scrolls.
 */
export function Dialog({ open, ...rest }: DialogProps) {
  return open ? <OpenDialog {...rest} /> : null;
}

function OpenDialog({
  title,
  onClose,
  busy = false,
  actions,
  children,
}: Omit<DialogProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Before the element is removed: only closing gives the focus back.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // A browser would begin with what scrolls. The first field scrolls into view; without a field
    // the dialog begins at its top.
    const first = dialog?.querySelector<HTMLElement>(CONTROLS);
    first?.focus({ preventScroll: !first.matches(FIELDS) });
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClose={() => {
        // Reached only when a browser closes it on a second Escape, which cannot be prevented.
        if (ref.current?.open) return;
        if (busy) ref.current?.showModal();
        else onClose();
      }}
      // It scrolls as a whole only where not even a few lines fit between the title and the buttons.
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] flex-col overflow-y-auto rounded-xl border border-line bg-surface text-text shadow-raised open:flex"
    >
      <h2
        id={titleId}
        className="shrink-0 px-5 pt-5 pb-3 text-xl font-semibold text-balance sm:px-6 sm:pt-6"
      >
        {title}
      </h2>
      <Content titleId={titleId}>{children}</Content>
      {actions && (
        <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-line px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          {actions}
        </div>
      )}
    </dialog>
  );
}

/** What scrolls. Without a control inside, it is a stop of its own, for scrolling with the keyboard. */
function Content({ titleId, children }: { titleId: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [isStop, setIsStop] = useState(false);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (!frame.current || !content.current) return;
      const { scrollHeight, clientHeight } = frame.current;
      setIsStop(scrollHeight > clientHeight && !content.current.querySelector(CONTROLS));
    });
    for (const { current } of [frame, content]) if (current) observer.observe(current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={frame}
      {...(isStop ? { role: 'region', 'aria-labelledby': titleId, tabIndex: 0 } : {})}
      className="min-h-24 overflow-y-auto px-5 pb-5 sm:px-6 sm:pb-6"
    >
      <div ref={content} className="grid gap-4">
        {children}
      </div>
    </div>
  );
}
