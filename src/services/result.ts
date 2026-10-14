/** Renvoie les données d'une réponse Supabase, ou lève son erreur. */
export function unwrap<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw result.error
  return result.data as NonNullable<T>
}

const PAGE = 1000

/** Lit toutes les lignes d'une requête par pages de 1 000 (limite de l'API Supabase). */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = []
  for (let start = 0; ; start += PAGE) {
    const rows = unwrap(await page(start, start + PAGE - 1))
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}
