/** Keeps the place of what is being loaded. `label` says what that is, like `Loading the cases`. */
export function Skeleton({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <output className="appear-late grid gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, line) => (
        <span key={line} className="h-12 rounded-lg bg-line motion-safe:animate-pulse" />
      ))}
    </output>
  );
}
