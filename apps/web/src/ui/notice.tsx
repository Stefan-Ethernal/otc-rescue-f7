import type { ReactNode } from 'react';

export type NoticeKind = 'info' | 'success' | 'warning' | 'danger';

const colours: Record<NoticeKind, string> = {
  info: 'border-approved bg-approved-soft text-approved',
  success: 'border-settled bg-settled-soft text-settled',
  warning: 'border-pending bg-pending-soft text-pending',
  danger: 'border-rejected bg-rejected-soft text-rejected',
};

export interface NoticeProps {
  kind: NoticeKind;
  title?: string;
  children?: ReactNode;
  /** A button, like `Try again`. */
  action?: ReactNode;
}

/** Says what happened, and is read out: a problem at once, the rest when there is a pause. */
export function Notice({ kind, title, children, action }: NoticeProps) {
  const isProblem = kind === 'warning' || kind === 'danger';
  return (
    <div
      role={isProblem ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-r-lg border-l-4 px-4 py-3 ${colours[kind]}`}
    >
      <div className="grid min-w-0 gap-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}
