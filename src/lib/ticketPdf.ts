/**
 * PDF au format ticket (80 mm de large, hauteur ajustée au contenu), dessiné en texte avec jsPDF.
 * jsPDF est chargé à la demande pour ne pas alourdir l'application.
 */
import type { TicketBlock } from '@/domain/invoice'

const PAGE_WIDTH = 80
const MARGIN = 4
const CONTENT = PAGE_WIDTH - 2 * MARGIN
const SIZES = { title: 16, normal: 9, large: 11 }
const LINE = (pt: number) => pt * 0.3528 * 1.3 // hauteur d'une ligne en mm
const SEPARATOR_HEIGHT = 4

// Polices standard du PDF : jeu de caractères Windows-1252. Espaces insécables → espace simple,
// caractères hors jeu → « ? » (jamais de texte illisible).
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'
export function pdfSafeText(text: string): string {
  return [...text.replace(/[   ]/g, ' ')]
    .map((c) => (c.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.includes(c) ? c : '?'))
    .join('')
}

type Doc = import('jspdf').jsPDF

/** Dessine les blocs ; avec `measureOnly`, renvoie seulement la hauteur nécessaire. */
function layout(doc: Doc, blocks: TicketBlock[], draw: boolean): number {
  let y = MARGIN
  const font = (pt: number, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(pt)
  }
  const wrap = (text: string, width: number) => doc.splitTextToSize(pdfSafeText(text), width) as string[]

  for (const b of blocks) {
    if (b.kind === 'separator') {
      if (draw) {
        doc.setLineDashPattern([0.8, 0.8], 0)
        doc.setLineWidth(0.2)
        doc.line(MARGIN, y + SEPARATOR_HEIGHT / 2, PAGE_WIDTH - MARGIN, y + SEPARATOR_HEIGHT / 2)
        doc.setLineDashPattern([], 0)
      }
      y += SEPARATOR_HEIGHT
      continue
    }
    if (b.kind === 'title' || b.kind === 'center') {
      const pt = b.kind === 'title' ? SIZES.title : SIZES.normal
      font(pt, b.kind === 'title' || b.bold)
      for (const l of wrap(b.text, CONTENT)) {
        y += LINE(pt)
        if (draw) doc.text(l, PAGE_WIDTH / 2, y - LINE(pt) * 0.25, { align: 'center' })
      }
      continue
    }
    if (b.kind === 'text') {
      font(SIZES.normal, b.bold)
      const x = MARGIN + (b.indent ? 3 : 0)
      for (const l of wrap(b.text, CONTENT - (b.indent ? 3 : 0))) {
        y += LINE(SIZES.normal)
        if (draw) doc.text(l, x, y - LINE(SIZES.normal) * 0.25)
      }
      continue
    }
    // Paire libellé / montant : montant aligné à droite sur la première ligne du libellé.
    const pt = b.large ? SIZES.large : SIZES.normal
    font(pt, b.bold)
    const value = pdfSafeText(b.value)
    const indent = b.indent ? 3 : 0
    const labelWidth = CONTENT - indent - doc.getTextWidth(value) - 2
    wrap(b.label, labelWidth).forEach((l, i) => {
      y += LINE(pt)
      if (!draw) return
      doc.text(l, MARGIN + indent, y - LINE(pt) * 0.25)
      if (i === 0) doc.text(value, PAGE_WIDTH - MARGIN, y - LINE(pt) * 0.25, { align: 'right' })
    })
  }
  return y + MARGIN
}

/** PDF du ticket : une seule page étroite, à la hauteur du contenu. */
export async function ticketPdf(blocks: TicketBlock[], title: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const probe = new jsPDF({ unit: 'mm', format: [PAGE_WIDTH, 300] })
  const height = Math.max(60, layout(probe, blocks, false))
  const doc = new jsPDF({ unit: 'mm', format: [PAGE_WIDTH, height], orientation: 'portrait' })
  doc.setProperties({ title: pdfSafeText(title) })
  layout(doc, blocks, true)
  return doc.output('blob')
}
