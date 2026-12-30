import type { ComponentProps, MouseEvent } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonKind = 'primary' | 'secondary' | 'danger' | 'quiet';

const shape =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-center font-medium ' +
  'transition-colors md:min-h-10';

const kinds: Record<ButtonKind, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-strong',
  secondary: 'border border-line-strong bg-surface text-text hover:bg-accent-soft',
  danger: 'bg-danger text-on-danger hover:bg-danger-strong',
  quiet: 'text-accent hover:bg-accent-soft',
};

export interface ButtonProps extends ComponentProps<'button'> {
  kind?: ButtonKind;
  /** The work of the button is going on: it cannot be pressed, but keeps the focus. */
  busy?: boolean;
  /** Shown instead of the label meanwhile, like `Saving…`. */
  busyText?: string;
}

export function Button({
  kind = 'primary',
  busy = false,
  busyText,
  className = '',
  type = 'button',
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy)
      event.preventDefault(); // which also stops the form from being sent
    else onClick?.(event);
  };
  return (
    <button
      {...rest}
      type={type}
      aria-disabled={busy || undefined}
      onClick={press}
      className={`${shape} ${kinds[kind]} disabled:opacity-50 aria-disabled:cursor-progress aria-disabled:opacity-70 ${className}`}
    >
      {busy ? (busyText ?? children) : children}
    </button>
  );
}

/** A link that looks like a button, for going somewhere instead of doing something. */
export function ButtonLink({
  kind = 'primary',
  className = '',
  ...rest
}: LinkProps & { kind?: ButtonKind }) {
  return <Link {...rest} className={`${shape} ${kinds[kind]} ${className}`} />;
}
