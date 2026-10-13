/** Texte normalisé pour la recherche : minuscules, sans accents ni espaces superflus. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Vrai si tous les mots de la recherche apparaissent dans le texte (accents ignorés). */
export function matchesSearch(text: string, query: string): boolean {
  const words = normalizeText(query).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalizeText(text)
  return words.every((w) => haystack.includes(w))
}
