/** Mise en forme lisible des entrées du journal d'audit (qui, quoi, quand, avant → après). */
import { formatEuros } from '@/domain/money'

type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }

export const TABLE_LABELS: Record<string, string> = {
  sales_days: 'Journée',
  products: 'Produit',
  categories: 'Catégorie',
  product_variants: 'Variante',
  product_channel_prices: 'Prix plateforme',
  category_supplements: 'Supplément de catégorie',
  formulas: 'Formule',
  formula_items: 'Composition de formule',
  offers: 'Offre',
  vat_rates: 'Taux de TVA',
  payment_methods: 'Moyen de paiement',
  platforms: 'Plateforme',
  platform_payouts: 'Versement plateforme',
  adjustments: 'Ajustement',
  settings: 'Paramètres',
  profiles: 'Profil',
  devices: 'Appareil',
}

const ACTION_LABELS: Record<string, string> = {
  insert: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  reopen_day: 'Réouverture de journée',
  lock_month: 'Verrouillage du mois',
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nom',
  price_cents: 'Prix',
  menu_supplement_cents: 'Supplément menu',
  menu_label: 'Libellé menu',
  active: 'Actif',
  sort_order: 'Ordre',
  status: 'Statut',
  kind: 'Type',
  category_id: 'Catégorie',
  description: 'Description',
  condition: 'Condition',
  starts_on: 'Début',
  ends_on: 'Fin',
  cash_float_start_cents: 'Fond de caisse début',
  cash_float_end_cents: 'Fond de caisse fin',
  cash_counted_cents: 'Espèces comptées',
  card_terminal_cents: 'Total TPE',
  meal_voucher_cents: 'Tickets restaurant',
  z_ticket_cents: 'Ticket Z',
  closing_comment: 'Commentaire',
  commission_bp: 'Commission',
  payout_delay_days: 'Délai de versement',
  discrepancy_threshold_cents: 'Seuil d\'écart',
  default_cash_float_cents: 'Fond de caisse par défaut',
  cash_count_includes_float: 'Comptage avec fond',
  is_default: 'Par défaut',
  amount_cents: 'Montant',
  received_cents: 'Montant reçu',
  expected_cents: 'Montant attendu',
  received_on: 'Reçu le',
  role: 'Rôle',
}

const VALUE_LABELS: Record<string, string> = {
  draft: 'brouillon',
  validated: 'validée',
  locked: 'verrouillée',
  pending: 'en attente',
  received: 'reçu',
  discrepancy: 'écart',
}

const IGNORED = new Set(['id', 'created_at', 'updated_at', 'validated_at', 'validated_by', 'locked_at', 'locked_by', 'author_id'])

function formatValue(key: string, value: Json | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'oui' : 'non'
  if (typeof value === 'number' && key.endsWith('_cents')) return formatEuros(value)
  if (typeof value === 'number' && key.endsWith('_bp')) return `${value / 100} %`
  if (typeof value === 'string') return VALUE_LABELS[value] ?? value
  return JSON.stringify(value)
}

export type AuditEntryLike = {
  action: string
  table_name: string
  row_id: string | null
  before: Json | null
  after: Json | null
  reason: string | null
}

export type AuditDescription = { action: string; subject: string; changes: string[] }

function asRecord(v: Json | null): Record<string, Json | undefined> {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
}

export function describeAuditEntry(entry: AuditEntryLike): AuditDescription {
  const before = asRecord(entry.before)
  const after = asRecord(entry.after)
  const row = Object.keys(after).length > 0 ? after : before
  const label =
    (typeof row.name === 'string' && row.name) ||
    (typeof row.service_date === 'string' && row.service_date.split('-').reverse().join('/')) ||
    (typeof row.label === 'string' && row.label) ||
    (typeof row.reason === 'string' && `« ${row.reason} »`) ||
    (entry.action === 'lock_month' && entry.row_id) ||
    ''
  const subject = [TABLE_LABELS[entry.table_name] ?? entry.table_name, label].filter(Boolean).join(' · ')

  let changes: string[] = []
  if (entry.action === 'update') {
    changes = Object.keys({ ...before, ...after })
      .filter((k) => !IGNORED.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .map((k) => `${FIELD_LABELS[k] ?? k} : ${formatValue(k, before[k])} → ${formatValue(k, after[k])}`)
  } else if (entry.action === 'insert' && typeof after.price_cents === 'number') {
    changes = [`Prix : ${formatValue('price_cents', after.price_cents)}`]
  } else if (entry.action === 'insert' && typeof after.amount_cents === 'number') {
    changes = [`Montant : ${formatValue('amount_cents', after.amount_cents)}`]
  }
  if (entry.reason) changes.push(`Motif : ${entry.reason}`)

  return { action: ACTION_LABELS[entry.action] ?? entry.action, subject, changes }
}
