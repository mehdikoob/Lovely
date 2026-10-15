import { describe, expect, it } from 'vitest'
import { csvAmount, csvCell, csvDate, csvRate, toCsv } from './csv'

describe('csv', () => {
  it('échappe les cellules contenant ; " ou retour à la ligne', () => {
    expect(csvCell('Crispy')).toBe('Crispy')
    expect(csvCell('Frites; boisson')).toBe('"Frites; boisson"')
    expect(csvCell('Dit "génial"')).toBe('"Dit ""génial"""')
    expect(csvCell('ligne 1\nligne 2')).toBe('"ligne 1\nligne 2"')
    expect(csvCell(null)).toBe('')
    expect(csvCell(3)).toBe('3')
  })

  it('neutralise les formules de tableur sans toucher aux montants négatifs', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvCell('+33 6 00')).toBe("'+33 6 00")
    expect(csvCell('@SOMME(A1)')).toBe("'@SOMME(A1)")
    expect(csvCell('-cmd')).toBe("'-cmd")
    expect(csvCell('-2,50')).toBe('-2,50')
    expect(csvCell(-3)).toBe('-3')
  })

  it('produit un fichier UTF-8 avec BOM, point-virgule et CRLF', () => {
    const csv = toCsv({ headers: ['Date', 'Montant'], rows: [['13/10/2026', '6,50']] })
    expect(csv).toBe('﻿Date;Montant\r\n13/10/2026;6,50\r\n')
  })

  it('formate montants, taux et dates à la française', () => {
    expect(csvAmount(650)).toBe('6,50')
    expect(csvAmount(-250)).toBe('-2,50')
    expect(csvAmount(123456)).toBe('1234,56')
    expect(csvAmount(null)).toBe('')
    expect(csvRate(1000)).toBe('10')
    expect(csvRate(550)).toBe('5,5')
    expect(csvRate(0)).toBe('0')
    expect(csvDate('2026-10-13')).toBe('13/10/2026')
    expect(csvDate('2026-10-13T17:05:00Z')).toBe('13/10/2026')
  })
})
