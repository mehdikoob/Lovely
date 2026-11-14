import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Field } from '@/components/ui'
import { displayNameSchema, inviteUserSchema } from '@/domain/schemas/users'
import { pathErrors } from '@/domain/schemas/common'
import { errorMessage } from '@/lib/errors'
import { useAuth } from '@/features/auth/AuthContext'
import { clearTrustedDeviceToken } from '@/features/auth/trustedDevice'
import { forgetTrustedDevices } from '@/services/auth.service'
import { deleteUser, fetchUsers, inviteUser, renameUser, resetUserMfa, setUserActive, type AppUser } from '@/services/users.service'

const usersKey = ['users'] as const

function useUserMutation<T>(fn: (v: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => queryClient.invalidateQueries({ queryKey: usersKey }) })
}

const lastSeen = (u: AppUser) =>
  u.pending
    ? 'Invitation envoyée, jamais connecté'
    : `Dernière connexion : ${new Date(u.last_sign_in_at!).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' })}`

/**
 * Utilisateurs : un seul rôle (administrateur). Invitation par e-mail, désactivation, suppression, nom affiché.
 * Toujours au moins un administrateur actif : on ne peut ni se désactiver ni se supprimer soi-même
 * (et la base refuse de retirer le dernier).
 */
export function UsersSettings() {
  const users = useQuery({ queryKey: usersKey, queryFn: fetchUsers })
  const toggle = useUserMutation(({ id, active }: { id: string; active: boolean }) => setUserActive(id, active))

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-2xl">Utilisateurs</h2>
        <p className="text-sm text-muted">
          Rôle unique : administrateur. Chaque utilisateur a accès à toute l'application. Il y a toujours au moins un administrateur actif : tu ne peux ni désactiver ni supprimer ton propre compte. La connexion demande un code à 6 chiffres (double authentification), sauf sur un appareil de confiance pendant 30 jours.
        </p>
      </div>
      {users.isError && <Alert tone="danger">{errorMessage(users.error)}</Alert>}
      {toggle.isError && <Alert tone="danger">{errorMessage(toggle.error)}</Alert>}
      {!users.data ? (
        !users.isError && <p className="text-muted">Chargement…</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border">
          {users.data.map((u) => (
            <UserRow key={u.id} user={u} busy={toggle.isPending} onToggle={() => toggle.mutate({ id: u.id, active: !u.active })} />
          ))}
        </ul>
      )}
      <InviteForm />
    </Card>
  )
}

function UserRow({ user, busy, onToggle }: { user: AppUser; busy: boolean; onToggle: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user.display_name)
  const [error, setError] = useState<string | undefined>()
  const rename = useUserMutation((n: string) => renameUser(user.id, n))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const remove = useUserMutation(() => deleteUser(user.id))
  const [confirmResetMfa, setConfirmResetMfa] = useState(false)
  const resetMfa = useUserMutation(() => resetUserMfa(user.id))

  function save() {
    const parsed = displayNameSchema.safeParse(name)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message)
    setError(undefined)
    rename.mutate(parsed.data, { onSuccess: () => setEditing(false) })
  }

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{user.display_name || user.email}</span>
            {user.is_me && <Badge tone="accent">Moi</Badge>}
            {!user.active && <Badge tone="danger">Désactivé</Badge>}
            {user.active && !user.mfa_enabled && <Badge tone="danger">Double authentification à configurer</Badge>}
          </p>
          <p className="truncate text-sm text-muted">{user.email}</p>
          <p className="text-xs text-muted">{lastSeen(user)}</p>
        </div>
        <span className="flex items-center gap-2">
          {!editing && (
            <Button variant="ghost" size="md" onClick={() => setEditing(true)}>
              Renommer
            </Button>
          )}
          {!user.is_me && (
            <Button variant="secondary" size="md" disabled={busy} onClick={onToggle}>
              {user.active ? 'Désactiver' : 'Réactiver'}
            </Button>
          )}
          {!user.is_me && user.mfa_enabled && !confirmResetMfa && (
            <Button variant="ghost" size="md" onClick={() => setConfirmResetMfa(true)}>
              Réinitialiser la double auth.
            </Button>
          )}
          {!user.is_me && !confirmDelete && (
            <Button variant="ghost" size="md" onClick={() => setConfirmDelete(true)}>
              Supprimer
            </Button>
          )}
        </span>
      </div>
      {confirmDelete && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary/50 p-3">
          <p className="text-sm">
            Supprimer définitivement le compte <strong>{user.email}</strong> ? Il ne pourra plus se connecter. Les ventes et achats qu'il a saisis sont conservés.
          </p>
          <span className="flex gap-2">
            <Button size="md" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Supprimer définitivement
            </Button>
            <Button variant="ghost" size="md" onClick={() => setConfirmDelete(false)}>
              Annuler
            </Button>
          </span>
        </div>
      )}
      {remove.isError && <Alert tone="danger">{errorMessage(remove.error)}</Alert>}
      {confirmResetMfa && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary/50 p-3">
          <p className="text-sm">
            Réinitialiser la double authentification de <strong>{user.email}</strong> (téléphone perdu ou changé) ? À sa prochaine connexion, il
            scannera un nouveau QR code. Ses appareils de confiance ne seront plus reconnus.
          </p>
          <span className="flex gap-2">
            <Button size="md" disabled={resetMfa.isPending} onClick={() => resetMfa.mutate(undefined, { onSuccess: () => setConfirmResetMfa(false) })}>
              Réinitialiser
            </Button>
            <Button variant="ghost" size="md" onClick={() => setConfirmResetMfa(false)}>
              Annuler
            </Button>
          </span>
        </div>
      )}
      {resetMfa.isError && <Alert tone="danger">{errorMessage(resetMfa.error)}</Alert>}
      {user.is_me && <ForgetDevices />}
      {editing && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field label="Nom affiché" value={name} error={error} onChange={(e) => setName(e.target.value)} />
          <Button variant="secondary" size="md" disabled={rename.isPending} onClick={save}>
            Enregistrer
          </Button>
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              setEditing(false)
              setName(user.display_name)
              setError(undefined)
            }}
          >
            Annuler
          </Button>
        </div>
      )}
      {rename.isError && <Alert tone="danger">{errorMessage(rename.error)}</Alert>}
    </li>
  )
}

/** Appareil perdu ou volé : plus aucun appareil de confiance, le code sera redemandé partout (ici compris). */
function ForgetDevices() {
  const { session, refreshMfa } = useAuth()
  const [confirm, setConfirm] = useState(false)
  const forget = useMutation({
    mutationFn: async () => {
      await forgetTrustedDevices()
      if (session) clearTrustedDeviceToken(session.user.id)
    },
    onSuccess: () => {
      setConfirm(false)
      void refreshMfa()
    },
  })

  return (
    <div className="space-y-2">
      {!confirm ? (
        <Button variant="ghost" size="md" onClick={() => setConfirm(true)}>
          Oublier mes appareils de confiance
        </Button>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary/50 p-3">
          <p className="text-sm">
            Le code à 6 chiffres sera redemandé à la prochaine connexion sur tous tes appareils. À faire si un appareil a été perdu ou volé.
          </p>
          <span className="flex gap-2">
            <Button size="md" disabled={forget.isPending} onClick={() => forget.mutate()}>
              Oublier
            </Button>
            <Button variant="ghost" size="md" onClick={() => setConfirm(false)}>
              Annuler
            </Button>
          </span>
        </div>
      )}
      {forget.isError && <Alert tone="danger">{errorMessage(forget.error)}</Alert>}
    </div>
  )
}

function InviteForm() {
  const [form, setForm] = useState({ email: '', display_name: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sentTo, setSentTo] = useState<string | undefined>()
  const invite = useUserMutation((v: { email: string; display_name: string }) => inviteUser(v.email, v.display_name))

  function send() {
    const parsed = inviteUserSchema.safeParse(form)
    if (!parsed.success) return setErrors(pathErrors(parsed.error))
    setErrors({})
    setSentTo(undefined)
    invite.mutate(parsed.data, {
      onSuccess: () => {
        setSentTo(parsed.data.email)
        setForm({ email: '', display_name: '' })
      },
    })
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <h3 className="font-display text-xl uppercase">Inviter un administrateur</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field
          label="E-mail"
          type="email"
          autoComplete="off"
          value={form.email}
          error={errors.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
        />
        <Field
          label="Nom affiché (facultatif)"
          value={form.display_name}
          error={errors.display_name}
          onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))}
        />
        <Button variant="secondary" disabled={invite.isPending} onClick={send}>
          Envoyer l'invitation
        </Button>
      </div>
      <p className="text-sm text-muted">La personne reçoit un e-mail avec un lien pour choisir son mot de passe.</p>
      {invite.isError && <Alert tone="danger">{errorMessage(invite.error)}</Alert>}
      {sentTo && <Alert tone="success">Invitation envoyée à {sentTo}.</Alert>}
    </div>
  )
}
