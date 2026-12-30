import type { ComponentProps } from 'react';
import { controlClasses, FieldFrame, type FieldTexts } from './field';

/** A choice of one, with every attribute of `select`; the children are `option` elements. */
export function Select({
  label,
  hint,
  error,
  className = '',
  ...select
}: FieldTexts & Omit<ComponentProps<'select'>, 'id'>) {
  return (
    <FieldFrame label={label} hint={hint} error={error}>
      {(control) => (
        <select {...select} {...control} className={`${controlClasses} h-11 ${className}`} />
      )}
    </FieldFrame>
  );
}
