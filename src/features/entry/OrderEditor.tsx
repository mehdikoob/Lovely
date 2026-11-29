import { useMemo, useState, type ReactNode } from 'react'
import { Alert, Amount, Button, Segmented, Stepper, cn } from '@/components/ui'
import { sortByOrder } from '@/domain/catalog'
import { formatAmountInput, formatEuros, parseEuros } from '@/domain/money'
import {
  ENTRY_SERVICE_MODES,
  PRESET_DISCOUNTS_BP,
  LOYALTY_DISCOUNT_BP,
  SERVICE_MODE_LABELS,
  formatPercentBp,
  parsePercentInput,
  computeLineTotals,
  summarizeOrder,
  type DraftLine,
  type ServiceMode,
} from '@/domain/order'
import type { CatalogData } from '@/services/catalog.service'
import type { EntryReference } from '@/services/entry.service'
import {
  applyPercentDiscount,
  percentDiscountOf,
  addSupplement,
  removeLine,
  setLineType,
  setQuantity,
  setServiceMode,
  setVariant,
  toggleMenu,
  type EditorState,
  type PricingContext,
} from './editor'

type Props = {
  state: EditorState
  onChange: (update: EditorUpdate) => void
  ctx: PricingContext
  catalog: CatalogData
  reference: EntryReference
  readOnly: boolean
  saving: boolean
  error: string | null
  onSave: () => void
  onReset: () => void
}

/** Mise à jour fonctionnelle : calculée sur l'état le plus récent (aucun appui perdu). */
export type EditorUpdate = (prev: EditorState) => EditorState

const newId = () => crypto.randomUUID()
const splitInitial = (cents: number | undefined) => (cents ? formatAmountInput(cents) : '')

export function OrderEditor({ state, onChange, ctx, catalog, reference, readOnly, saving, error, onSave, onReset }: Props) {
  const summary = summarizeOrder(state.lines, state.status)
  const mainLines = state.lines.filter((l) => l.parent_line_id === null)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl">{state.isExisting ? 'Modifier la commande' : 'Nouvelle commande'}</h2>
        {state.lines.length > 0 && !readOnly && (
          <Button variant="ghost" size="md" onClick={onReset}>
            {state.isExisting ? 'Fermer' : 'Vider'}
          </Button>
        )}
      </div>

      <Segmented<ServiceMode>
        label="Mode"
        size="sm"
        disabled={readOnly}
        value={state.service_mode}
        options={[
          // Une ancienne commande « sur place » garde son mode affiché tant qu'on ne le change pas.
          ...(ENTRY_SERVICE_MODES.includes(state.service_mode) ? [] : [state.service_mode]),
          ...ENTRY_SERVICE_MODES,
        ].map((m) => ({ value: m, label: SERVICE_MODE_LABELS[m] }))}
        onChange={(m) => onChange((prev) => setServiceMode(prev, m, ctx))}
      />

      {mainLines.length === 0 ? (
        <p className="rounded-card border border-dashed border-border py-8 text-center text-muted">
          Touche un produit pour l'ajouter.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border">
          {mainLines.map((line) => (
            <LineRow
              key={line.id}
              line={line}
              supplementLines={state.lines.filter((l) => l.parent_line_id === line.id)}
              onChange={onChange}
              ctx={ctx}
              catalog={catalog}
              readOnly={readOnly}
            />
          ))}
        </ul>
      )}

      {/* Remise : 5 % fidélité, 10 % ou taux libre. Les boutons disparaissent une fois la remise appliquée ;
          on la retire avec « Retirer » sur sa ligne. */}
      {!readOnly && percentDiscountOf(state) === null && state.lines.some((l) => l.line_type === 'sale' || l.line_type === 'promo') && (
        <DiscountPicker onApply={(bp) => onChange((prev) => applyPercentDiscount(prev, bp, newId))} />
      )}

      <div className="flex items-end justify-between gap-3 border-t border-border pt-3">
        <div className="text-sm text-muted">
          {summary.item_count} article{summary.item_count > 1 ? 's' : ''}
          {summary.free_value_cents > 0 && <> · offert {formatEuros(summary.free_value_cents)}</>}
          {summary.discount_cents > 0 && <> · remise {formatEuros(summary.discount_cents)}</>}
        </div>
        <Amount cents={summary.total_cents} className="text-3xl" />
      </div>

      <PaymentSection state={state} onChange={onChange} reference={reference} total={summary.total_cents} readOnly={readOnly} />

      {/* Pas de statut à choisir : une commande saisie est une commande servie (décision du gérant). */}
      <div className="space-y-3">
        <input
          type="text"
          placeholder="Note (facultatif)"
          aria-label="Note"
          disabled={readOnly}
          value={state.note}
          maxLength={200}
          onChange={(e) => { const note = e.target.value; onChange((prev) => ({ ...prev, note })) }}
          className="block w-full min-h-12 rounded-card border border-border bg-bg px-4 focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {!readOnly && (
        <Button className="w-full" disabled={saving || state.lines.length === 0} onClick={onSave}>
          {state.isExisting ? 'Enregistrer les modifications' : 'Enregistrer la commande'}
        </Button>
      )}
    </div>
  )
}

// Ligne ----------------------------------------------------------------------------------------

type LineRowProps = {
  line: DraftLine
  supplementLines: DraftLine[]
  onChange: (update: EditorUpdate) => void
  ctx: PricingContext
  catalog: CatalogData
  readOnly: boolean
}

function LineRow({ line, supplementLines, onChange, ctx, catalog, readOnly }: LineRowProps) {
  const [expanded, setExpanded] = useState(false)
  const product = line.product_id ? ctx.productsById.get(line.product_id) : undefined

  const variants = useMemo(
    () => (product ? sortByOrder(catalog.variants.filter((v) => v.product_id === product.id && v.active)) : []),
    [catalog.variants, product],
  )
  const supplements = useMemo(() => {
    if (!product) return []
    const ids = catalog.categorySupplements.filter((cs) => cs.category_id === product.category_id).map((cs) => cs.product_id)
    return sortByOrder(catalog.products.filter((p) => ids.includes(p.id) && p.active))
  }, [catalog, product])

  const total = computeLineTotals(line)
  // « Menu » pour les burgers, « Avec boisson » pour les Crousty et les salades.
  const menuLabel = product?.menu_label === 'Avec boisson' ? 'Avec boisson' : 'Menu'
  const isProductLine = line.line_type !== 'discount' && line.line_type !== 'promo'
  const hasOptions = isProductLine && (variants.length > 0 || supplements.length > 0)
  const muted = line.line_type === 'free' || line.line_type === 'cancellation'

  return (
    <li className="space-y-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn('font-semibold', line.line_type === 'cancellation' && 'text-muted line-through')}>
            {line.product_name}
            {line.variant_name && <span className="font-normal text-muted"> · {line.variant_name}</span>}
            {line.is_menu && <span className="font-normal text-amount"> · {menuLabel.toLocaleLowerCase('fr')}</span>}
          </p>
          {line.line_type !== 'sale' && (
            <p className={cn('text-xs uppercase tracking-wide', line.line_type === 'discount' ? 'text-primary' : 'text-muted')}>
              {line.line_type === 'free'
                ? 'Offert'
                : line.line_type === 'cancellation'
                  ? 'Annulé'
                  : line.line_type === 'promo'
                    ? 'Offre promo'
                    : 'Remise'}
            </p>
          )}
        </div>
        {muted ? (
          <span className="tabular text-sm text-muted line-through">{formatEuros(total.catalog_value_cents)}</span>
        ) : (
          <Amount cents={total.total_ttc_cents} className="text-lg" />
        )}
      </div>

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          {line.line_type !== 'discount' ? (
            <Stepper
              label={line.product_name}
              value={line.quantity}
              onChange={(q) => onChange((prev) => setQuantity(prev, line.id, q))}
            />
          ) : (
            <Button variant="secondary" size="md" onClick={() => onChange((prev) => removeLine(prev, line.id))}>
              Retirer
            </Button>
          )}
          {line.menu_supplement_cents > 0 && isProductLine && (
            <Chip active={line.is_menu} onClick={() => onChange((prev) => toggleMenu(prev, line.id))}>
              {menuLabel} +{formatEuros(line.menu_supplement_cents)}
            </Chip>
          )}
          {/* Plus de choix Vente / Offert / Annulé (gérant, 16/10/2026) : une ligne héritée d'une ancienne commande peut seulement être remise en vente. */}
          {isProductLine && muted && (
            <Chip active={false} onClick={() => onChange((prev) => setLineType(prev, line.id, 'sale'))}>
              Remettre en vente
            </Chip>
          )}
          {hasOptions && (
            <Chip active={expanded} onClick={() => setExpanded((e) => !e)}>
              Options {expanded ? '▴' : '▾'}
            </Chip>
          )}
        </div>
      )}

      {expanded && !readOnly && (
        <div className="space-y-2 rounded-card bg-bg p-2">
          {variants.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {variants.map((v) => (
                <Chip
                  key={v.id}
                  active={line.variant_id === v.id}
                  onClick={() => onChange((prev) => setVariant(prev, line.id, line.variant_id === v.id ? null : v))}
                >
                  {v.name}
                </Chip>
              ))}
            </div>
          )}
          {supplements.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {supplements.map((s) => (
                <Chip key={s.id} onClick={() => onChange((prev) => addSupplement(prev, line.id, s, ctx, newId))}>
                  + {s.name} {formatEuros(s.price_cents)}
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}

      {supplementLines.length > 0 && (
        <ul className="space-y-1 border-l-2 border-border pl-3">
          {supplementLines.map((child) => (
            <li key={child.id} className="flex items-center justify-between gap-2">
              <span className="text-sm">+ {child.product_name}</span>
              <span className="flex items-center gap-2">
                {!readOnly && (
                  <Stepper
                    label={child.product_name}
                    value={child.quantity}
                    onChange={(q) => onChange((prev) => setQuantity(prev, child.id, q))}
                  />
                )}
                <Amount cents={computeLineTotals(child).total_ttc_cents} className="text-sm" muted={muted} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'min-h-10 rounded-full border px-3 text-sm font-medium',
        active ? 'border-transparent bg-primary-soft text-on-primary-soft' : 'border-border text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  )
}

// Paiement ----------------------------------------------------------------------------------------

type PaymentProps = {
  state: EditorState
  onChange: (update: EditorUpdate) => void
  reference: EntryReference
  total: number
  readOnly: boolean
}

function PaymentSection({ state, onChange, reference, total, readOnly }: PaymentProps) {
  const methods = reference.paymentMethods.filter((m) => m.active)
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>({})

  if (state.status === 'cancelled' || total === 0) return null

  if (state.payment.kind === 'single') {
    const selected = state.payment.payment_method_id
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted">Paiement</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {methods.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={readOnly}
              aria-pressed={selected === m.id}
              onClick={() => onChange((prev) => ({ ...prev, payment: { kind: 'single', payment_method_id: m.id } }))}
              className={cn(
                'min-h-12 rounded-card border px-3 font-medium',
                selected === m.id ? 'border-primary bg-primary text-on-primary' : 'border-border bg-bg text-muted hover:text-text',
              )}
            >
              {m.name}
            </button>
          ))}
        </div>
        {!readOnly && (
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              const first = selected ?? methods[0]?.id
              setSplitInputs(first ? { [first]: formatAmountInput(total) } : {})
              onChange((prev) => ({
                ...prev,
                payment: { kind: 'split', payments: first ? [{ id: newId(), payment_method_id: first, amount_cents: total }] : [] },
              }))
            }}
          >
            Répartir sur plusieurs moyens
          </Button>
        )}
      </div>
    )
  }

  const payments = state.payment.payments
  const paid = payments.reduce((s, p) => s + p.amount_cents, 0)
  const remaining = total - paid

  function setAmount(methodId: string, input: string) {
    setSplitInputs((s) => ({ ...s, [methodId]: input }))
    const cents = parseEuros(input) ?? 0
    onChange((prev) => {
      const current = prev.payment.kind === 'split' ? prev.payment.payments : []
      const others = current.filter((p) => p.payment_method_id !== methodId)
      const existing = current.find((p) => p.payment_method_id === methodId)
      return {
        ...prev,
        payment: {
          kind: 'split',
          payments: cents > 0 ? [...others, { id: existing?.id ?? newId(), payment_method_id: methodId, amount_cents: cents }] : others,
        },
      }
    })
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">Paiement réparti</p>
      {methods.map((m) => (
        <label key={m.id} className="flex items-center justify-between gap-3">
          <span>{m.name}</span>
          <input
            type="text"
            inputMode="decimal"
            disabled={readOnly}
            placeholder="0,00"
            value={splitInputs[m.id] ?? splitInitial(payments.find((p) => p.payment_method_id === m.id)?.amount_cents)}
            onChange={(e) => setAmount(m.id, e.target.value)}
            className="tabular min-h-12 w-32 rounded-card border border-border bg-bg px-3 text-right text-lg focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </label>
      ))}
      <p className={cn('text-sm', remaining === 0 ? 'text-success' : 'text-primary')}>
        {remaining === 0
          ? 'Répartition complète.'
          : remaining > 0
            ? `Reste à répartir : ${formatEuros(remaining)}`
            : `Dépassement : ${formatEuros(-remaining)}`}
      </p>
      {!readOnly && (
        <Button
          variant="ghost"
          size="md"
          onClick={() =>
            onChange((prev) => ({ ...prev, payment: { kind: 'single', payment_method_id: payments[0]?.payment_method_id ?? null } }))
          }
        >
          Un seul moyen de paiement
        </Button>
      )}
    </div>
  )
}

/** Choix de la remise : 5 % fidélité, 10 %, ou pourcentage libre saisi au clavier. */
function DiscountPicker({ onApply }: { onApply: (bp: number) => void }) {
  const [custom, setCustom] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function applyCustom() {
    const bp = parsePercentInput(custom ?? '')
    if (bp === null) return setError('Pourcentage entre 0 et 100, par exemple 15 ou 7,5.')
    setError(null)
    setCustom(null)
    onApply(bp)
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-muted">Remise</span>
        {PRESET_DISCOUNTS_BP.map((bp) => (
          <Button key={bp} variant="secondary" size="md" onClick={() => onApply(bp)}>
            {bp === LOYALTY_DISCOUNT_BP ? `Fidélité ${formatPercentBp(bp)} %` : `${formatPercentBp(bp)} %`}
          </Button>
        ))}
        {custom === null && (
          <Button variant="ghost" size="md" onClick={() => setCustom('')}>
            Autre %
          </Button>
        )}
      </div>
      {custom !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            applyCustom()
          }}
        >
          <label className="flex items-center gap-2">
            <span className="sr-only">Remise en pourcentage</span>
            <input
              autoFocus
              inputMode="decimal"
              placeholder="15"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="tabular block min-h-12 w-24 rounded-card border border-border bg-bg px-3 text-right text-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <span className="text-lg">%</span>
          </label>
          <Button type="submit" size="md">
            Appliquer
          </Button>
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              setCustom(null)
              setError(null)
            }}
          >
            Annuler
          </Button>
          {error && <p className="w-full text-sm text-primary">{error}</p>}
        </form>
      )}
    </div>
  )
}
