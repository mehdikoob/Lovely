import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from './cn'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  className?: string
}

/**
 * Fenêtre modale native (<dialog>) : piège le focus, se ferme avec Échap.
 * Plein écran sur mobile, centrée sur tablette et ordinateur.
 */
export function Dialog({ open, onClose, title, children, footer, className }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={cn(
        'm-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-text backdrop:bg-black/75',
        'sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-card sm:border sm:border-border',
        className,
      )}
    >
      {open && (
        <div className="flex h-full max-h-[100dvh] flex-col sm:max-h-[90dvh]">
          <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="truncate text-2xl">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex size-12 shrink-0 items-center justify-center rounded-card text-2xl text-muted hover:bg-card-hover hover:text-text"
            >
              ×
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
          {footer && <footer className="flex gap-3 border-t border-border px-4 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}
