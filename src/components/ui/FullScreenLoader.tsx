export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-live="polite">
      <span className="font-display text-lg uppercase tracking-widest text-muted">Chargement…</span>
    </div>
  )
}
