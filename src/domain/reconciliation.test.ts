import { describe, expect, it } from 'vitest'
import { cashTakings, checkValidation, reconcile, type ClosingCounts } from './reconciliation'

const noCounts: ClosingCounts = {
  cash_float_start_cents: null,
  cash_float_end_cents: null,
  cash_counted_cents: null,
  card_terminal_cents: null,
  meal_voucher_cents: null,
  z_ticket_cents: null,
}
const settings = { cash_count_includes_float: true, discrepancy_threshold_cents: 500 }

const payments = [
  { kind: 'cash' as const, total_cents: 12000 },
  { kind: 'card' as const, total_cents: 30000 },
  { kind: 'platform' as const, total_cents: 5000 },
]

describe('cashTakings', () => {
  it('retire le fond de caisse si le comptage l\'inclut', () => {
    const counts = { ...noCounts, cash_float_start_cents: 10000, cash_counted_cents: 22000 }
    expect(cashTakings(counts, true)).toBe(12000)
    expect(cashTakings(counts, false)).toBe(22000)
    expect(cashTakings(noCounts, true)).toBeNull()
  })
})

describe('reconcile', () => {
  it('calcule le théorique par moyen et les écarts', () => {
    const r = reconcile(47000, payments, {
      ...noCounts,
      cash_float_start_cents: 10000,
      cash_counted_cents: 21800, // 11 800 encaissés → -2 €
      card_terminal_cents: 30000,
    }, settings)

    expect(r.byKind).toEqual({ cash: 12000, card: 30000, meal_voucher: 0, platform: 5000, other: 0 })
    expect(r.unallocated_cents).toBe(0)
    expect(r.lines.map((l) => [l.key, l.expected, l.actual, l.diff, l.exceeds])).toEqual([
      ['cash', 12000, 11800, -200, false],
      ['card', 30000, 30000, 0, false],
      ['meal_voucher', 0, null, null, false],
    ])
    expect(r.needsComment).toBe(false)
  })

  it('signale un écart au-delà du seuil (en plus ou en moins)', () => {
    const r = reconcile(47000, payments, { ...noCounts, cash_counted_cents: 11000, card_terminal_cents: 30600 }, settings)
    expect(r.lines.find((l) => l.key === 'cash')).toMatchObject({ diff: -1000, exceeds: true })
    expect(r.lines.find((l) => l.key === 'card')).toMatchObject({ diff: 600, exceeds: true })
    expect(r.needsComment).toBe(true)
  })

  it('un écart égal au seuil est toléré', () => {
    const r = reconcile(12000, [payments[0]!], { ...noCounts, cash_counted_cents: 11500 }, { ...settings, cash_count_includes_float: false })
    expect(r.lines[0]).toMatchObject({ diff: -500, exceeds: false })
  })

  it('compare le ticket Z au CA s\'il est saisi', () => {
    const r = reconcile(47000, payments, { ...noCounts, z_ticket_cents: 46000 }, settings)
    expect(r.lines.at(-1)).toMatchObject({ key: 'z_ticket', expected: 47000, diff: -1000, exceeds: true })
  })

  it('détecte le CA non affecté à un moyen de paiement (lot sans répartition)', () => {
    const r = reconcile(60000, payments, noCounts, settings)
    expect(r.unallocated_cents).toBe(13000)
    expect(r.needsComment).toBe(true)
  })
})

describe('checkValidation', () => {
  it('exige les comptages attendus, la synchro et un commentaire si besoin', () => {
    const r = reconcile(47000, payments, { ...noCounts, cash_counted_cents: 10000, cash_float_start_cents: 0 }, settings)
    const check = checkValidation(r, '', 2)
    expect(check.ok).toBe(false)
    if (check.ok) return
    expect(check.errors).toEqual([
      '2 commande(s) pas encore synchronisée(s) : attends le retour du réseau.',
      'Saisis le montant réel : CB (TPE).',
      'Écart au-delà du seuil : un commentaire est obligatoire.',
    ])
  })

  it('valide une journée juste', () => {
    const r = reconcile(42000, payments.slice(0, 2), { ...noCounts, cash_counted_cents: 12000, card_terminal_cents: 30000 }, {
      ...settings,
      cash_count_includes_float: false,
    })
    expect(checkValidation(r, '', 0)).toEqual({ ok: true })
  })

  it('une journée vide se valide sans comptage', () => {
    expect(checkValidation(reconcile(0, [], noCounts, settings), '', 0)).toEqual({ ok: true })
  })
})
