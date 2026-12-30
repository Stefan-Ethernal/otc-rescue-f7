import { type ReactNode, useEffect, useRef } from 'react';

export interface StepProps {
  title: string;
  /** The person has just come here from another step, so the focus goes to the heading. */
  takesFocus: boolean;
  children: ReactNode;
}

/** One step of the request, like `Section`, with a heading that can take the focus. */
export function Step({ title, takesFocus, children }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const takesFocusAtFirst = useRef(takesFocus);

  useEffect(() => {
    if (!takesFocusAtFirst.current) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <section className="grid gap-5 rounded-xl border border-line bg-surface p-4 sm:p-6">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-4 text-xl font-semibold outline-none">
        {title}
      </h2>
      {children}
    </section>
  );
}
