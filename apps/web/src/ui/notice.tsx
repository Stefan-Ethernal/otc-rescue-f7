import {
  createContext,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

export type NoticeKind = 'info' | 'success' | 'warning' | 'danger';

const colours: Record<NoticeKind, string> = {
  info: 'border-approved bg-approved-soft text-approved',
  success: 'border-settled bg-settled-soft text-settled',
  warning: 'border-pending bg-pending-soft text-pending',
  danger: 'border-rejected bg-rejected-soft text-rejected',
};

type Announce = (id: string, text: string | null) => void;

const AnnounceContext = createContext<Announce>(() => undefined);

/**
 * Reads out what the calm notices inside say. A screen reader ignores a live region that arrives
 * filled, so this one is always there, and takes their text.
 */
export function Announcer({ children }: { children: ReactNode }) {
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const announce = useCallback<Announce>((id, text) => {
    setTexts(({ [id]: _last, ...others }) => (text === null ? others : { ...others, [id]: text }));
  }, []);
  return (
    <AnnounceContext value={announce}>
      {children}
      <output aria-atomic="false" className="sr-only">
        {Object.entries(texts).map(([id, text]) => (
          <span key={id}>{text}</span>
        ))}
      </output>
    </AnnounceContext>
  );
}

export interface NoticeProps {
  kind: NoticeKind;
  title?: string;
  children?: ReactNode;
  /** A button, like `Try again`. */
  action?: ReactNode;
  /** With `tabIndex={-1}`, for moving the focus to it. */
  ref?: Ref<HTMLDivElement>;
  tabIndex?: number;
}

/**
 * Says what happened, and is read out: a problem at once, the rest by the `Announcer` when there is a
 * pause.
 */
export function Notice({ kind, title, children, action, ref, tabIndex }: NoticeProps) {
  const isProblem = kind === 'warning' || kind === 'danger';
  const words = useRef<HTMLDivElement>(null);
  const announce = useContext(AnnounceContext);
  const id = useId();

  useEffect(() => {
    if (isProblem) return undefined;
    const parts = Array.from(words.current?.children ?? [], ({ textContent }) => textContent);
    announce(id, parts.join('. '));
    return () => announce(id, null);
  }, [announce, children, id, isProblem, title]);

  return (
    <div
      ref={ref}
      tabIndex={tabIndex}
      role={isProblem ? 'alert' : undefined}
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-r-lg border-l-4 px-4 py-3 ${colours[kind]}`}
    >
      <div ref={words} className="grid min-w-0 gap-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}
