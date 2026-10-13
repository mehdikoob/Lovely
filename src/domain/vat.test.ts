import { describe, expect, it } from 'vitest'
import { resolveVatRate, splitTtc } from './vat'

describe('splitTtc', () => {
  it('franchise (taux 0) : HT = TTC', () => {
    expect(splitTtc(650, 0)).toEqual({ ht: 650, vat: 0 })
  })

  it('découpe au centime avec HT + TVA = TTC', () => {
    expect(splitTtc(1000, 1000)).toEqual({ ht: 909, vat: 91 }) // 10 %
    expect(splitTtc(650, 550)).toEqual({ ht: 616, vat: 34 }) // 5,5 %
    for (const ttc of [1, 99, 650, 2190, 123457]) {
      for (const bp of [550, 1000, 2000]) {
        const { ht, vat } = splitTtc(ttc, bp)
        expect(ht + vat).toBe(ttc)
      }
    }
  })

  it('arrondit de façon symétrique pour les montants négatifs (remises)', () => {
    expect(splitTtc(-1000, 1000)).toEqual({ ht: -909, vat: -91 })
    expect(splitTtc(0, 1000)).toEqual({ ht: 0, vat: 0 })
    expect(Object.is(splitTtc(-1, 1000).vat, -0)).toBe(false)
  })
})

describe('resolveVatRate', () => {
  const rates = new Map([
    ['r10', 1000],
    ['r55', 550],
  ])
  const category = { vat_dine_in_id: 'r10', vat_takeaway_id: 'r55', vat_delivery_id: 'r55' }
  const product = { vat_dine_in_id: null, vat_takeaway_id: 'r10', vat_delivery_id: null }

  it('renvoie toujours 0 en franchise', () => {
    expect(resolveVatRate('franchise', 'dine_in', product, category, rates)).toBe(0)
  })

  it('prend le taux du produit, sinon celui de la catégorie, selon le mode', () => {
    expect(resolveVatRate('assujetti', 'takeaway', product, category, rates)).toBe(1000)
    expect(resolveVatRate('assujetti', 'dine_in', product, category, rates)).toBe(1000)
    expect(resolveVatRate('assujetti', 'delivery', product, category, rates)).toBe(550)
  })

  it('renvoie null si aucun taux n\'est défini (saisie à bloquer)', () => {
    const empty = { vat_dine_in_id: null, vat_takeaway_id: null, vat_delivery_id: null }
    expect(resolveVatRate('assujetti', 'dine_in', empty, empty, rates)).toBeNull()
    expect(resolveVatRate('assujetti', 'dine_in', { ...empty, vat_dine_in_id: 'inconnu' }, null, rates)).toBeNull()
  })
})
