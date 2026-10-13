import { describe, expect, it } from 'vitest'
import { formatAmountInput, formatEuros, parseEuros, sumCents } from './money'

describe('formatAmountInput', () => {
  it('formate pour un champ de saisie, réversible avec parseEuros', () => {
    expect(formatAmountInput(650)).toBe('6,50')
    expect(formatAmountInput(5)).toBe('0,05')
    expect(formatAmountInput(-120)).toBe('-1,20')
    for (const c of [0, 5, 99, 100, 650, 3290, -120]) expect(parseEuros(formatAmountInput(c))).toBe(c)
  })
})

describe('formatEuros', () => {
  it('formate les centimes en euros à la française', () => {
    expect(formatEuros(650)).toBe('6,50 €')
    expect(formatEuros(0)).toBe('0,00 €')
    expect(formatEuros(123456)).toBe('1 234,56 €')
    expect(formatEuros(-120)).toBe('-1,20 €')
  })

  it('refuse les montants non entiers', () => {
    expect(() => formatEuros(6.5)).toThrow()
  })
})

describe('parseEuros', () => {
  it.each([
    ['6,50', 650],
    ['6.5', 650],
    ['6', 600],
    ['6,50 €', 650],
    [' 10,9 ', 1090],
    ['-1,20', -120],
    ['0,05', 5],
  ])('« %s » → %i centimes', (input, expected) => {
    expect(parseEuros(input)).toBe(expected)
  })

  it.each(['', 'abc', '6,505', '6,5,0', '--2'])('rejette « %s »', (input) => {
    expect(parseEuros(input)).toBeNull()
  })
})

describe('sumCents', () => {
  it('additionne sans erreur flottante', () => {
    expect(sumCents([10, 20, 30])).toBe(60)
    expect(sumCents(Array(10).fill(10))).toBe(100)
    expect(sumCents([])).toBe(0)
  })
})
