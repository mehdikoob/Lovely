/**
 * Jeton « appareil de confiance » gardé dans ce navigateur (un par compte).
 * Sans lui (navigation privée, données effacées), le code est simplement redemandé.
 */
const key = (userId: string) => `o81.trustedDevice.${userId}`

export function readTrustedDeviceToken(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId))
  } catch {
    return null
  }
}

export function saveTrustedDeviceToken(userId: string, token: string): void {
  try {
    localStorage.setItem(key(userId), token)
  } catch {
    // Stockage indisponible : le code sera redemandé à la prochaine connexion.
  }
}

export function clearTrustedDeviceToken(userId: string): void {
  try {
    localStorage.removeItem(key(userId))
  } catch {
    // rien à faire
  }
}
