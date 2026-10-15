/**
 * Format CSV pour l'expert-comptable (spec §12) :
 * séparateur point-virgule, montants en euros avec virgule décimale (sans séparateur de milliers),
 * dates JJ/MM/AAAA, fins de ligne CRLF, UTF-8 avec BOM (accents corrects dans Excel).
 */
import { formatAmountInput, type Cents } from './money'

export type CsvCell = string | number | null | undefined
export type CsvTable = { headers: string[]; rows: CsvCell[][] }

const SEPARATOR = ';'
const EOL = '\r\n'
const BOM = '﻿'

/** Échappe une cellule : guillemets si elle contient ; " ou un retour à la ligne. */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  // Injection de formule (tableur) : un texte commençant par = + @ ou - (hors nombre) est neutralisé par une apostrophe.
  const raw = String(value)
  const text = typeof value === 'string' && /^([=+@\t\r]|-(?![\d,.]))/.test(raw) ? `'${raw}` : raw
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(table: CsvTable): string {
  const lines = [table.headers, ...table.rows].map((row) => row.map(csvCell).join(SEPARATOR))
  return BOM + lines.join(EOL) + EOL
}

/** Montant en centimes → « 6,50 » (vide si absent). */
export function csvAmount(cents: Cents | null | undefined): string {
  return cents === null || cents === undefined ? '' : formatAmountInput(cents)
}

/** Taux en points de base → « 10 » / « 5,5 ». */
export function csvRate(bp: number): string {
  return formatAmountInput(bp).replace(/,00$/, '').replace(/(,\d)0$/, '$1')
}

/** Date ISO « 2026-10-13 » → « 13/10/2026 ». */
export function csvDate(isoDay: string | null | undefined): string {
  if (!isoDay) return ''
  const [y, m, d] = isoDay.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export const csvBool = (v: boolean) => (v ? 'oui' : 'non')
