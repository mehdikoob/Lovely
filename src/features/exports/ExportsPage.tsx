import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Alert, BrushStroke, Button, Card } from '@/components/ui'
import { toCsv } from '@/domain/csv'
import { FRANCHISE_MENTION } from '@/domain/exports'
import { addMonths, formatDate, monthBounds, todayIso } from '@/lib/dates'
import { downloadTextFile } from '@/lib/download'
import { errorMessage } from '@/lib/errors'
import { fetchExportData, fetchFirstServiceDate } from '@/services/exports.service'
import { availableExports, buildExport, exportFileName, type ExportKey } from './buildExports'

const ISO = /^\d{4}-\d{2}-\d{2}$/

export function ExportsPage() {
  const today = todayIso()
  const [params, setParams] = useSearchParams()
  const lastMonth = monthBounds(addMonths(today.slice(0, 7), -1))
  const valid = (v: string | null) => (v && ISO.test(v) ? v : null)
  let from = valid(params.get('du')) ?? lastMonth.first
  let to = valid(params.get('au')) ?? lastMonth.last
  if (from > to) [from, to] = [to, from]
  const setRange = (f: string, t: string) => setParams({ du: f, au: t }, { replace: true })

  const data = useQuery({ queryKey: ['exports', from, to], queryFn: () => fetchExportData(from, to) })
  const firstDate = useQuery({ queryKey: ['exports', 'first-date'], queryFn: fetchFirstServiceDate })
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const franchise = data.data?.settings.vat_regime !== 'assujetti'
  const exportsList = availableExports(franchise)

  const thisMonth = monthBounds(today.slice(0, 7))
  const presets = [
    { label: 'Mois dernier', from: lastMonth.first, to: lastMonth.last },
    { label: 'Mois en cours', from: thisMonth.first, to: today },
    { label: 'Année en cours', from: `${today.slice(0, 4)}-01-01`, to: today },
    ...(firstDate.data ? [{ label: "Tout l'historique", from: firstDate.data, to: today }] : []),
  ]

  function download(key: ExportKey) {
    if (!data.data) return
    try {
      downloadTextFile(exportFileName(key, from, to), toCsv(buildExport(key, data.data)))
      setDownloadError(null)
    } catch (e) {
      setDownloadError(errorMessage(e))
    }
  }

  async function downloadAll() {
    for (const e of exportsList) {
      download(e.key)
      // Petit délai : certains navigateurs bloquent les téléchargements simultanés.
      await new Promise((r) => setTimeout(r, 400))
    }
  }

  const counts: Record<ExportKey, number> | null = data.data
    ? {
        ventes: data.data.orders.reduce((s, o) => s + o.order_lines.length, 0),
        synthese: data.data.days.length,
        tva: data.data.vat.length,
        paiements: data.data.payments.length,
        ajustements: data.data.adjustments.length,
        versements: data.data.payouts.length,
        achats: data.data.purchases.length,
      }
    : null

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden">
        <BrushStroke className="-left-6 top-1 h-14 w-[80%]" />
        <h1 className="relative text-4xl sm:text-5xl">Exports</h1>
      </section>

      <Card className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button
              key={p.label}
              variant={p.from === from && p.to === to ? 'primary' : 'secondary'}
              size="md"
              onClick={() => setRange(p.from, p.to)}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Début de période"
            value={from}
            max={today}
            onChange={(e) => e.target.value && setRange(e.target.value, to)}
            className="tabular min-h-12 rounded-card border border-border bg-bg px-3 focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="text-muted">au</span>
          <input
            type="date"
            aria-label="Fin de période"
            value={to}
            max={today}
            onChange={(e) => e.target.value && setRange(from, e.target.value)}
            className="tabular min-h-12 rounded-card border border-border bg-bg px-3 focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <p className="text-sm text-muted">
          Fichiers CSV prêts pour l'expert-comptable : séparateur point-virgule, montants en euros avec virgule, dates
          JJ/MM/AAAA. Ils s'ouvrent directement dans Excel ou LibreOffice.
        </p>
        {franchise && (
          <p className="text-xs text-muted">
            Franchise de TVA : montants sans colonnes HT/TVA, mention « {FRANCHISE_MENTION} » en fin de synthèse.
          </p>
        )}
      </Card>

      {data.isError && <Alert tone="danger">{errorMessage(data.error)}</Alert>}
      {downloadError && <Alert tone="danger">{downloadError}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2">
        {exportsList.map((e) => (
          <Card key={e.key} className="flex flex-col justify-between gap-3">
            <div>
              <h2 className="text-xl">{e.title}</h2>
              <p className="text-sm text-muted">{e.description}</p>
              <p className="mt-1 text-xs text-muted tabular">
                {counts ? `${counts[e.key]} ligne(s) de données` : 'Préparation…'}
              </p>
            </div>
            <Button variant="secondary" size="md" disabled={!data.data} onClick={() => download(e.key)}>
              Télécharger
            </Button>
          </Card>
        ))}
      </div>

      <Button className="w-full" disabled={!data.data || data.isFetching} onClick={() => void downloadAll()}>
        Tout télécharger ({formatDate(from)} → {formatDate(to)})
      </Button>
    </div>
  )
}
