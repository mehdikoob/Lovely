import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import type { Tables } from '@/types/database'
import { supabase } from './supabase'

export type Profile = Tables<'profiles'>
export type { AuthChangeEvent, Session }

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

/** S'abonne aux changements de session. Renvoie la fonction de désabonnement. */
export function onAuthChange(callback: (event: AuthChangeEvent, session: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange(callback)
  return () => data.subscription.unsubscribe()
}

export async function fetchMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  return data
}

/** Envoie l'e-mail de réinitialisation ; le lien ramène sur `redirectTo`. */
export async function requestPasswordReset(email: string, redirectTo: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) throw error
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

// --- Double authentification (code à 6 chiffres, application d'authentification) -------------

export type TotpEnrollment = { factorId: string; qrCode: string; secret: string }

/** Facteur TOTP vérifié du compte (le premier), ou null si la double authentification n'est pas configurée. */
export async function verifiedTotpFactorId(): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) throw error
  return data.totp.find((f) => f.status === 'verified')?.id ?? null
}

/** Démarre l'inscription d'un téléphone : QR code à scanner. Les inscriptions inachevées sont d'abord retirées. */
export async function startTotpEnrollment(): Promise<TotpEnrollment> {
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
  if (listError) throw listError
  for (const f of factors.all) {
    if (f.status !== 'verified') {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id })
      if (error) throw error
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: "O'81", issuer: "O'81" })
  if (error) throw error
  return { factorId: data.id, qrCode: safeSvgDataUrl(data.totp.qr_code), secret: data.totp.secret }
}

/** Le QR code arrive en SVG brut dans une URL data: (« # » non encodé : image cassée) ; on le réencode. */
function safeSvgDataUrl(qr: string): string {
  const start = qr.indexOf('<svg')
  if (start < 0) return qr
  let svg = qr.slice(start)
  try {
    svg = decodeURIComponent(svg)
  } catch {
    // déjà brut
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** Vérifie un code à 6 chiffres : la session passe au niveau aal2. */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
  if (error) throw error
}

/** Vrai si la session courante doit encore saisir un code (facteur configuré, session aal1). */
export async function needsTotpChallenge(): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error) throw error
  return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2'
}

/** La base accorde-t-elle l'accès aux données à cette session (code récent ou appareil de confiance) ? */
export async function mfaSatisfied(): Promise<boolean> {
  const { data, error } = await supabase.rpc('mfa_satisfied')
  // Base pas encore migrée (mise en production du site avant la base) : rien n'est exigé côté serveur.
  if (error?.code === 'PGRST202') return true
  if (error) throw error
  return data === true
}

/** Fait confiance à cet appareil 30 jours (juste après un code). Renvoie le jeton à garder dans le navigateur. */
export async function trustThisDevice(label: string): Promise<string> {
  const { data, error } = await supabase.rpc('trust_device', { p_label: label })
  if (error) throw error
  return data
}

/** Nouvelle connexion depuis un appareil de confiance : vrai si la base l'accepte sans code. */
export async function resumeTrustedDevice(token: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('resume_trusted_device', { p_token: token })
  if (error) throw error
  return data === true
}

/** Oublie tous les appareils de confiance du compte : le code sera redemandé partout. */
export async function forgetTrustedDevices(): Promise<void> {
  const { error } = await supabase.rpc('forget_trusted_devices')
  if (error) throw error
}
