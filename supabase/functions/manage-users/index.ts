// Gestion des utilisateurs (rôle unique : admin). Exécutée côté Supabase : la clé service_role
// reste dans l'environnement de la fonction, jamais dans le site ni dans le dépôt.
// Chaque appel vérifie que l'appelant est un administrateur actif.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const ALLOWED_ORIGINS = ['https://o81.vercel.app', 'http://localhost:5173']
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const BANNED = '876000h' // ~100 ans : compte désactivé

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin')
  const headers = { ...cors(origin), 'Content-Type': 'application/json' }
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  const fail = (message: string, status = 400) => reply({ error: message }, status)

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return fail('Méthode non autorisée', 405)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Appelant : session valide + administrateur actif.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller.user) return fail('Session invalide', 401)
  const { data: callerProfile } = await admin.from('profiles').select('role, active').eq('id', caller.user.id).maybeSingle()
  if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.active) return fail('Action réservée aux administrateurs', 403)
  // Double authentification : même règle que la base (code récent ou appareil de confiance).
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: mfaOk, error: mfaError } = await asCaller.rpc('mfa_satisfied')
  if (mfaError || mfaOk !== true) return fail('Double authentification requise', 403)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail('Requête invalide')
  }
  const action = String(body.action ?? '')

  try {
    // Liste des comptes
    if (action === 'list') {
      const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 })
      if (error) throw error
      const { data: profiles, error: pError } = await admin.from('profiles').select('id, display_name, role, active')
      if (pError) throw pError
      const byId = new Map(profiles.map((p) => [p.id, p]))
      const users = data.users
        .map((u) => {
          const p = byId.get(u.id)
          return {
            id: u.id,
            email: u.email ?? '',
            display_name: p?.display_name ?? '',
            active: p?.active === true && p?.role === 'admin',
            pending: !u.last_sign_in_at,
            mfa_enabled: (u.factors ?? []).some((f) => f.status === 'verified'),
            last_sign_in_at: u.last_sign_in_at ?? null,
            created_at: u.created_at,
            is_me: u.id === caller.user.id,
          }
        })
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
      return reply({ users })
    }

    // Invitation d'un nouvel administrateur : e-mail avec un lien pour choisir son mot de passe.
    if (action === 'invite') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const displayName = String(body.display_name ?? '').trim().slice(0, 60)
      if (!EMAIL.test(email)) return fail('Adresse e-mail invalide')
      const redirectTo = `${origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]}/nouveau-mot-de-passe`
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
        data: displayName ? { display_name: displayName } : undefined,
      })
      if (error) {
        if (/already|registered|exists/i.test(error.message)) return fail('Un compte existe déjà avec cette adresse')
        // Service d'e-mails gratuit de Supabase : quelques envois par heure seulement.
        if (error.status === 429 || /rate limit/i.test(error.message))
          return fail("Limite d'envoi d'e-mails atteinte (service gratuit de Supabase : quelques e-mails par heure). Réessaie dans une heure ou configure un service d'envoi (SMTP).", 429)
        if (/not authorized|address not authorized/i.test(error.message))
          return fail("Cette adresse ne peut pas recevoir d'e-mail tant qu'un service d'envoi (SMTP) n'est pas configuré dans Supabase.")
        throw error
      }
      // Rôle unique : tout compte invité par un administrateur est administrateur.
      const { error: pError } = await admin
        .from('profiles')
        .update({ role: 'admin', active: true, ...(displayName ? { display_name: displayName } : {}) })
        .eq('id', data.user.id)
      if (pError) throw pError
      return reply({ ok: true })
    }

    // Désactivation / réactivation (jamais soi-même) : accès coupé et connexion bloquée.
    if (action === 'set_active') {
      const userId = String(body.user_id ?? '')
      const active = body.active === true
      if (!userId) return fail('Utilisateur manquant')
      if (userId === caller.user.id) return fail('Tu ne peux pas désactiver ton propre compte')
      const { error: pError } = await admin.from('profiles').update({ active, role: 'admin' }).eq('id', userId)
      if (pError) throw pError
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : BANNED })
      if (error) throw error
      return reply({ ok: true })
    }

    // Suppression définitive du compte (jamais soi-même). Les ventes, achats, etc. qu'il a saisis restent.
    // L'appelant étant lui-même administrateur actif, il en reste toujours au moins un ;
    // la base le garantit aussi (trigger keep_one_admin).
    if (action === 'delete') {
      const userId = String(body.user_id ?? '')
      if (!userId) return fail('Utilisateur manquant')
      if (userId === caller.user.id) return fail('Tu ne peux pas supprimer ton propre compte')
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) throw error
      return reply({ ok: true })
    }

    // Téléphone perdu : retire la double authentification d'un autre compte (jamais soi-même).
    // À sa prochaine connexion, il inscrira un nouveau téléphone ; ses anciens appareils de confiance ne valent plus.
    if (action === 'reset_mfa') {
      const userId = String(body.user_id ?? '')
      if (!userId) return fail('Utilisateur manquant')
      if (userId === caller.user.id) return fail('Demande à un autre administrateur de réinitialiser ta double authentification')
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId })
      if (error) throw error
      for (const f of data.factors) {
        const { error: dError } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId })
        if (dError) throw dError
      }
      return reply({ ok: true })
    }

    // Nom affiché
    if (action === 'rename') {
      const userId = String(body.user_id ?? '')
      const displayName = String(body.display_name ?? '').trim().slice(0, 60)
      if (!userId || !displayName) return fail('Nom invalide')
      const { error } = await admin.from('profiles').update({ display_name: displayName }).eq('id', userId)
      if (error) throw error
      return reply({ ok: true })
    }

    return fail('Action inconnue')
  } catch (e) {
    // Les erreurs PostgREST ne sont pas des Error : on lit leur champ message.
    const message = String((e as { message?: unknown })?.message ?? e)
    if (/dernier gérant actif/.test(message)) return fail('Impossible de désactiver le dernier administrateur actif')
    console.error(message)
    return fail('Erreur serveur, réessaie dans un instant', 500)
  }
})
