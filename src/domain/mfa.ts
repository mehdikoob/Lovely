/**
 * Double authentification : règles pures (saisie du code, nom de l'appareil).
 * La vraie protection est en base (private.mfa_ok : code récent ou appareil de confiance).
 */

/** Durée pendant laquelle un appareil de confiance n'a plus besoin du code (miroir de private.mfa_trust_window). */
export const MFA_TRUST_DAYS = 30

/** Garde uniquement les chiffres saisis (espaces, tirets tolérés), au plus 6. */
export function normalizeTotpCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6)
}

export function isCompleteTotpCode(code: string): boolean {
  return /^\d{6}$/.test(code)
}

/** Nom lisible de l'appareil, d'après le navigateur (ex. « iPhone · Safari »). */
export function deviceLabel(userAgent: string): string {
  const ua = userAgent
  const device = /iPad/.test(ua)
    ? 'iPad'
    : /iPhone/.test(ua)
      ? 'iPhone'
      : /Android/.test(ua)
        ? /Mobile/.test(ua) ? 'Téléphone Android' : 'Tablette Android'
        : /Windows/.test(ua)
          ? 'PC Windows'
          : /Macintosh|Mac OS X/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Ordinateur Linux'
              : 'Appareil'
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /Firefox|FxiOS/.test(ua)
        ? 'Firefox'
        : /Chrome|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari/.test(ua)
            ? 'Safari'
            : ''
  return browser ? `${device} · ${browser}` : device
}

/** Session et niveau d'authentification lus dans le jeton d'accès (sans vérifier la signature : simple repère d'affichage). */
export function jwtSessionInfo(accessToken: string): { sessionId: string | null; aal: string | null } {
  try {
    const part = accessToken.split('.')[1] ?? ''
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))
    const claims = JSON.parse(json) as { session_id?: unknown; aal?: unknown }
    return {
      sessionId: typeof claims.session_id === 'string' ? claims.session_id : null,
      aal: typeof claims.aal === 'string' ? claims.aal : null,
    }
  } catch {
    return { sessionId: null, aal: null }
  }
}
