import { type ComponentProps, type ReactNode, useId } from 'react';

export const controlClasses =
  'block w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-text ' +
  'placeholder:text-quiet aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger';

export interface FieldTexts {
  label: string;
  /** What to enter, before anything is wrong. */
  hint?: ReactNode;
  /** What is wrong and what to do. */
  error?: string | undefined;
}

interface ControlAttributes {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

/** Ties label, hint and error to the control that `children` draws with the given attributes. */
export function FieldFrame({
  label,
  hint,
  error,
  children,
}: FieldTexts & { children: (control: ControlAttributes) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {hint && (
        <p id={hintId} className="text-sm text-quiet">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** One line of text, with every attribute of `input`. */
export function Field({
  label,
  hint,
  error,
  className = '',
  ...input
}: FieldTexts & Omit<ComponentProps<'input'>, 'id'>) {
  return (
    <FieldFrame label={label} hint={hint} error={error}>
      {(control) => (
        <input {...input} {...control} className={`${controlClasses} h-11 ${className}`} />
      )}
    </FieldFrame>
  );
}

/** Several lines of text, with every attribute of `textarea`. */
export function TextArea({
  label,
  hint,
  error,
  className = '',
  rows = 3,
  ...input
}: FieldTexts & Omit<ComponentProps<'textarea'>, 'id'>) {
  return (
    <FieldFrame label={label} hint={hint} error={error}>
      {(control) => (
        <textarea
          {...input}
          {...control}
          rows={rows}
          className={`${controlClasses} py-2 ${className}`}
        />
      )}
    </FieldFrame>
  );
}
