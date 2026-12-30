import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';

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

/**
 * Asks something before going on. What is inside starts anew each time it opens, and afterwards the
 * focus is back where it was.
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
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-5 text-text shadow-raised sm:p-6"
    >
      <h2 id={titleId} className="text-xl font-semibold text-balance">
        {title}
      </h2>
      <div className="mt-3 grid gap-4">{children}</div>
      {actions && (
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{actions}</div>
      )}
    </dialog>
  );
}
