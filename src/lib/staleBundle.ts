/**
 * Après une mise en production, un onglet resté ouvert réclame encore les fichiers de l'ancienne
 * version (noms avec empreinte, ex. DashboardPage-B-a7BjUu.js), qui n'existent plus : le chargement
 * d'une page échoue. On recharge alors le site une fois pour récupérer la nouvelle version.
 */
const RELOAD_KEY = 'o81:stale-bundle-reload'
const RELOAD_COOLDOWN_MS = 30_000

/** Vrai si l'erreur vient d'un fichier de l'application introuvable (ancienne version). */
export function isStaleBundleError(error: unknown): boolean {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : String(error ?? '')
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk .* failed/i.test(
    message,
  )
}

/** Faut-il recharger ? Pas si on vient déjà de le faire (évite une boucle si le problème est ailleurs). */
export function shouldReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > RELOAD_COOLDOWN_MS
}

/** Recharge la page une seule fois par période de 30 s. Renvoie vrai si un rechargement est lancé. */
export function reloadForNewVersion(): boolean {
  let last: number | null = null
  try {
    const raw = sessionStorage.getItem(RELOAD_KEY)
    last = raw ? Number(raw) : null
  } catch {
    // stockage indisponible : on recharge quand même une fois
  }
  const now = Date.now()
  if (!shouldReload(last, now)) return false
  try {
    sessionStorage.setItem(RELOAD_KEY, String(now))
  } catch {
    // ignoré
  }
  window.location.reload()
  return true
}
