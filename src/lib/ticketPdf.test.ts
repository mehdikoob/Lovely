import { describe, expect, it } from 'vitest'
import { pdfSafeText } from './ticketPdf'

describe('texte du PDF', () => {
  it('garde les accents et le symbole euro, remplace les espaces insécables', () => {
    expect(pdfSafeText('1 234,50 € – Émise')).toBe('1 234,50 € – Émise')
  })
  it('remplace les caractères hors police', () => {
    expect(pdfSafeText('Merci 🍔')).toBe('Merci ?')
  })
})
