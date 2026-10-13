/** Renvoie les données d'une réponse Supabase, ou lève son erreur. */
export function unwrap<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw result.error
  return result.data as NonNullable<T>
}
