import { describe, expect, it } from 'vitest'
import { matchesSearch, normalizeText } from './text'

describe('normalizeText', () => {
  it('retire accents, casse et espaces superflus', () => {
    expect(normalizeText('  Chèvre   Spéculoos ')).toBe('chevre speculoos')
  })
})

describe('matchesSearch', () => {
  it('trouve sans tenir compte des accents ni de la casse', () => {
    expect(matchesSearch('Tiramisu spéculoos', 'SPECU')).toBe(true)
    expect(matchesSearch('Chèvre', 'chev')).toBe(true)
  })

  it('exige tous les mots, dans n\'importe quel ordre', () => {
    expect(matchesSearch('Solo Krisskam', 'kam solo')).toBe(true)
    expect(matchesSearch('Solo Krisskam', 'duo kam')).toBe(false)
  })

  it('une recherche vide correspond à tout', () => {
    expect(matchesSearch('Crispy', '   ')).toBe(true)
  })
})
