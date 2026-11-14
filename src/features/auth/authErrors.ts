/** Traduit une erreur Supabase Auth en message compréhensible pour le gérant. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  email_not_confirmed: "Adresse e-mail pas encore confirmée : vérifie ta boîte mail.",
  user_banned: 'Ce compte est désactivé.',
  over_request_rate_limit: 'Trop de tentatives. Réessaie dans quelques minutes.',
  over_email_send_rate_limit: "Trop d'e-mails envoyés. Réessaie dans quelques minutes.",
  weak_password: 'Mot de passe trop faible : choisis-en un plus long.',
  same_password: "Le nouveau mot de passe doit être différent de l'ancien.",
  session_expired: 'Session expirée : reconnecte-toi.',
  session_not_found: 'Session expirée : reconnecte-toi.',
  mfa_verification_failed: 'Code incorrect. Tape le code affiché maintenant par l’application.',
  mfa_challenge_expired: 'Code expiré. Tape le nouveau code affiché par l’application.',
  insufficient_aal: "Tape d'abord le code de ton application d'authentification.",
  mfa_factor_name_conflict: 'Inscription déjà en cours : recharge la page.',
}

const GENERIC = 'Une erreur est survenue. Réessaie.'
const NETWORK = 'Connexion impossible : vérifie ta connexion internet.'

export function authErrorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return GENERIC
  const { code, message, status } = error as { code?: unknown; message?: unknown; status?: unknown }

  if (typeof code === 'string' && code in MESSAGES) return MESSAGES[code]!
  if (status === 0 || (typeof message === 'string' && /fetch|network/i.test(message))) return NETWORK
  return GENERIC
}
