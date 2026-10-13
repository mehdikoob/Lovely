/**
 * Montants : toujours des entiers en centimes (spec §5).
 * Aucune arithmétique flottante sur des euros ailleurs que dans ce module.
 */
export type Cents = number

const eurFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
})

export function assertCents(value: number): asserts value is Cents {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Montant invalide (centimes entiers attendus) : ${value}`)
  }
}

/** 650 → « 6,50 € » */
export function formatEuros(cents: Cents): string {
  assertCents(cents)
  return eurFormatter.format(cents / 100).replace(/ | /g, ' ')
}

/**
 * Saisie utilisateur → centimes. Accepte « 6,50 », « 6.5 », « 6 », « 6,50 € », « -1,20 ».
 * Renvoie null si la saisie n'est pas un montant valide (max 2 décimales).
 */
export function parseEuros(input: string): Cents | null {
  const cleaned = input.replace(/[\s  €]/g, '').replace(',', '.')
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const [, sign, units, decimals = ''] = match
  const cents = Number(units) * 100 + Number(decimals.padEnd(2, '0'))
  return sign ? -cents : cents
}

/** 650 → « 6,50 » : valeur pré-remplie d'un champ de saisie (sans symbole). */
export function formatAmountInput(cents: Cents): string {
  assertCents(cents)
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

/** Somme sûre d'une liste de montants en centimes. */
export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((acc, v) => {
    assertCents(v)
    return acc + v
  }, 0)
}
