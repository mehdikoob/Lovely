import type { CsvTable } from '@/domain/csv'
import {
  adjustmentsExport,
  dailySummaryExport,
  franchiseVariant,
  paymentsExport,
  payoutsExport,
  purchasesExport,
  salesDetailExport,
  vatExport,
} from '@/domain/exports'
import type { PaymentKind } from '@/domain/reconciliation'
import type { ExportData } from '@/services/exports.service'

export type ExportKey = 'ventes' | 'synthese' | 'tva' | 'paiements' | 'ajustements' | 'versements' | 'achats'

export const EXPORTS: ReadonlyArray<{ key: ExportKey; title: string; description: string }> = [
  { key: 'ventes', title: 'Ventes détaillées', description: 'Une ligne par article vendu, offert, annulé ou remisé, avec quantités et montants.' },
  { key: 'synthese', title: 'Synthèse journalière', description: 'CA, encaissements par moyen de paiement, comptages, écarts et commentaires par journée.' },
  { key: 'tva', title: 'TVA par taux', description: 'Base HT, TVA et TTC par journée et par taux, avec totaux de la période.' },
  { key: 'paiements', title: 'Paiements', description: 'Montants encaissés par journée et par moyen de paiement, ajustements inclus.' },
  { key: 'ajustements', title: 'Ajustements', description: 'Corrections des journées validées : montant, motif, auteur et date.' },
  { key: 'versements', title: 'Versements plateformes', description: 'Versements attendus et reçus d\'Uber Eats et Deliveroo, avec écarts.' },
  { key: 'achats', title: 'Achats de marchandises', description: 'Une ligne par achat : produit, fournisseur, prix TTC du lot, quantité et prix unitaire.' },
]

/** Exports proposés : en franchise de TVA, pas d'export « TVA par taux » (aucune TVA collectée). */
export function availableExports(franchise: boolean) {
  return franchise ? EXPORTS.filter((e) => e.key !== 'tva') : EXPORTS
}

export function exportFileName(key: ExportKey, from: string, to: string): string {
  return `o81_${key}_${from}_au_${to}.csv`
}

const kind = (k: string | null) => k as PaymentKind | null

export function buildExport(key: ExportKey, data: ExportData): CsvTable {
  const table = buildFullExport(key, data)
  if (data.settings.vat_regime !== 'franchise') return table
  return key === 'ventes' || key === 'synthese' || key === 'ajustements' ? franchiseVariant(key, table) : table
}

function buildFullExport(key: ExportKey, data: ExportData): CsvTable {
  const methodName = (id: string | null) => data.paymentMethods.find((m) => m.id === id)?.name ?? null
  const payments = data.payments.map((p) => ({ ...p, payment_method_kind: kind(p.payment_method_kind) }))

  switch (key) {
    case 'ventes':
      return salesDetailExport(
        data.orders.map((o) => ({
          id: o.id,
          service_date: o.sales_days.service_date,
          created_at: o.created_at,
          entry_mode: o.entry_mode,
          service_mode: o.service_mode,
          channel: o.channel,
          status: o.status,
          note: o.note,
          lines: o.order_lines,
        })),
      )
    case 'synthese':
      return dailySummaryExport({
        days: data.days,
        summaries: data.summaries,
        vat: data.vat,
        payments,
        methodNames: data.paymentMethods.filter((m) => m.active).map((m) => m.name),
        settings: data.settings,
      })
    case 'tva':
      return vatExport(data.vat, data.settings.vat_regime === 'franchise')
    case 'paiements':
      return paymentsExport(payments)
    case 'ajustements':
      return adjustmentsExport(
        data.adjustments.map((a) => ({
          service_date: a.sales_days.service_date,
          created_at: a.created_at,
          kind: a.kind,
          amount_cents: a.amount_cents,
          amount_ht_cents: a.amount_ht_cents,
          amount_vat_cents: a.amount_vat_cents,
          vat_rate_bp: a.vat_rate_bp,
          payment_method_name: methodName(a.payment_method_id),
          reason: a.reason,
          author_name: a.author_id ? (data.profileNames.get(a.author_id) ?? null) : null,
        })),
      )
    case 'versements':
      return payoutsExport(
        data.payouts.map((p) => ({
          platform_name: p.platforms?.name ?? '',
          period_start: p.period_start,
          period_end: p.period_end,
          expected_cents: p.expected_cents,
          received_cents: p.received_cents,
          received_on: p.received_on,
          status: p.status,
          note: p.note,
        })),
      )
    case 'achats':
      return purchasesExport(data.purchases)
  }
}
