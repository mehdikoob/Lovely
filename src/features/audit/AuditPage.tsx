import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Alert, BrushStroke, Button, Card, SelectField } from '@/components/ui'
import { formatDateTime } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { AUDIT_PAGE_SIZE, fetchAuditLog, fetchProfileNames } from '@/services/audit.service'
import { TABLE_LABELS, describeAuditEntry } from './auditFormat'

/** Journal d'audit (lecture seule) : qui, quoi, quand, avant → après. */
export function AuditPage() {
  const [table, setTable] = useState('')
  const names = useQuery({ queryKey: ['audit', 'profiles'], queryFn: fetchProfileNames })
  const log = useInfiniteQuery({
    queryKey: ['audit', 'log', table],
    queryFn: ({ pageParam }) => fetchAuditLog({ beforeId: pageParam, table: table || undefined }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.length === AUDIT_PAGE_SIZE ? last.at(-1)!.id : undefined),
  })
  const entries = log.data?.pages.flat() ?? []

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Journal d'audit</h1>
      </section>

      <Card className="space-y-2">
        <p className="text-sm text-muted">
          Trace de toutes les actions sensibles (catalogue, prix, journées, ajustements, paramètres). Le journal ne peut
          être ni modifié ni effacé.
        </p>
        <SelectField
          label="Filtrer"
          value={table}
          options={[{ value: '', label: 'Tout' }, ...Object.entries(TABLE_LABELS).map(([value, label]) => ({ value, label }))]}
          onChange={(e) => setTable(e.target.value)}
        />
      </Card>

      {log.isError && <Alert tone="danger">{errorMessage(log.error)}</Alert>}
      {log.isPending && <p className="text-muted">Chargement…</p>}
      {!log.isPending && entries.length === 0 && <p className="text-muted">Aucune entrée.</p>}

      <ul className="space-y-2">
        {entries.map((e) => {
          const d = describeAuditEntry(e)
          return (
            <li key={e.id} className="rounded-card border border-border bg-card p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p>
                  <span className="font-semibold">{d.action}</span> <span className="text-muted">·</span> {d.subject}
                </p>
                <p className="text-xs text-muted tabular">
                  {formatDateTime(e.at)} · {e.actor_id ? (names.data?.get(e.actor_id) ?? 'utilisateur') : 'système'}
                </p>
              </div>
              {d.changes.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-sm text-muted">
                  {d.changes.map((c) => (
                    <li key={c} className="tabular">
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>

      {log.hasNextPage && (
        <Button variant="secondary" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>
          {log.isFetchingNextPage ? 'Chargement…' : 'Plus ancien'}
        </Button>
      )}
    </div>
  )
}
