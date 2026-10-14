import { describe, expect, it } from 'vitest'
import { moveItem, nextSortOrder, offerStatus, sortByOrder } from './catalog'

const items = [
  { id: 'c', sort_order: 3, name: 'Crispy' },
  { id: 'a', sort_order: 1, name: 'Avocat' },
  { id: 'b', sort_order: 2, name: 'Burger' },
]

describe('sortByOrder', () => {
  it("trie par ordre d'affichage puis par nom", () => {
    expect(sortByOrder(items).map((i) => i.id)).toEqual(['a', 'b', 'c'])
    const ties = [
      { id: '2', sort_order: 1, name: 'Zèbre' },
      { id: '1', sort_order: 1, name: 'Éclair' },
    ]
    expect(sortByOrder(ties).map((i) => i.id)).toEqual(['1', '2'])
  })

  it('ne modifie pas le tableau source', () => {
    const copy = [...items]
    sortByOrder(items)
    expect(items).toEqual(copy)
  })
})

describe('nextSortOrder', () => {
  it('place après le dernier', () => {
    expect(nextSortOrder(items)).toBe(4)
    expect(nextSortOrder([])).toBe(1)
  })
})

describe('moveItem', () => {
  it('échange avec le voisin et renvoie seulement les changements', () => {
    expect(moveItem(items, 'c', -1)).toEqual([
      { id: 'c', sort_order: 2 },
      { id: 'b', sort_order: 3 },
    ])
  })

  it('ne fait rien aux extrémités ou pour un id inconnu', () => {
    expect(moveItem(items, 'a', -1)).toEqual([])
    expect(moveItem(items, 'c', 1)).toEqual([])
    expect(moveItem(items, 'zzz', 1)).toEqual([])
  })

  it('renumérote des ordres irréguliers', () => {
    const irregular = [
      { id: 'x', sort_order: 10 },
      { id: 'y', sort_order: 20 },
      { id: 'z', sort_order: 30 },
    ]
    expect(moveItem(irregular, 'x', 1)).toEqual([
      { id: 'y', sort_order: 1 },
      { id: 'x', sort_order: 2 },
      { id: 'z', sort_order: 3 },
    ])
  })
})

describe('offerStatus', () => {
  const offer = { active: true, starts_on: '2026-10-13', ends_on: '2026-12-31' }

  it('détermine le statut selon la date (bornes incluses)', () => {
    expect(offerStatus(offer, '2026-10-12')).toBe('upcoming')
    expect(offerStatus(offer, '2026-10-13')).toBe('running')
    expect(offerStatus(offer, '2026-12-31')).toBe('running')
    expect(offerStatus(offer, '2027-01-01')).toBe('expired')
  })

  it('une offre désactivée reste désactivée, sauf si elle est terminée', () => {
    expect(offerStatus({ ...offer, active: false }, '2026-11-01')).toBe('inactive')
    expect(offerStatus({ ...offer, active: false }, '2027-02-01')).toBe('expired')
  })
})
