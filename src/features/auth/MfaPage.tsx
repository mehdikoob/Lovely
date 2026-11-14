import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Field, FullScreenLoader, Switch } from '@/components/ui'
import { MFA_TRUST_DAYS, deviceLabel, isCompleteTotpCode, normalizeTotpCode } from '@/domain/mfa'
import * as authService from '@/services/auth.service'
import { useAuth } from './AuthContext'
import { AuthLayout } from './AuthLayout'
import { authErrorMessage } from './authErrors'
import { saveTrustedDeviceToken } from './trustedDevice'

/** Écran affiché après le mot de passe tant que la double authentification n'est pas faite. */
export function MfaPage() {
  const { mfa, refreshMfa, signOut } = useAuth()

  if (mfa === 'error') {
    return (
      <AuthLayout title="Vérification impossible">
        <Alert tone="danger">La double authentification n'a pas pu être vérifiée. Vérifie ta connexion internet.</Alert>
        <Button className="w-full" onClick={() => void refreshMfa()}>
          Réessayer
        </Button>
        <SignOutLink onClick={() => void signOut()} />
      </AuthLayout>
    )
  }
  if (mfa === 'enroll') return <EnrollTotp />
  return <ChallengeTotp />
}

/** Première fois : inscrire l'application d'authentification du téléphone. */
function EnrollTotp() {
  const { signOut } = useAuth()
  const enrollment = useQuery({
    queryKey: ['auth', 'mfa-enrollment'],
    queryFn: authService.startTotpEnrollment,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
  const [showSecret, setShowSecret] = useState(false)

  if (enrollment.isPending) return <FullScreenLoader />

  return (
    <AuthLayout title="Double authentification">
      {enrollment.isError || !enrollment.data ? (
        <>
          <Alert tone="danger">{authErrorMessage(enrollment.error)}</Alert>
          <Button className="w-full" onClick={() => void enrollment.refetch()}>
            Réessayer
          </Button>
        </>
      ) : (
        <>
          <p className="text-muted">
            Pour protéger tes ventes, la connexion demande maintenant un <strong className="text-text">code à 6 chiffres</strong>{' '}
            affiché par ton téléphone.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Installe une application d'authentification : <strong>Google Authenticator</strong> ou{' '}
              <strong>Microsoft Authenticator</strong>.
            </li>
            <li>Dans l'application, ajoute un compte et scanne ce QR code.</li>
          </ol>
          <div className="flex justify-center">
            <img src={enrollment.data.qrCode} alt="QR code à scanner avec l'application d'authentification" className="h-48 w-48 rounded-card bg-bg p-2" />
          </div>
          <p className="text-center text-sm">
            {showSecret ? (
              <span className="tabular break-all font-mono text-text">{enrollment.data.secret}</span>
            ) : (
              <button type="button" className="text-muted underline underline-offset-4 hover:text-text" onClick={() => setShowSecret(true)}>
                Impossible de scanner ? Afficher la clé à saisir
              </button>
            )}
          </p>
          <ol className="list-decimal space-y-2 pl-5" start={3}>
            <li>Tape le code à 6 chiffres affiché par l'application.</li>
          </ol>
          <CodeForm factorId={enrollment.data.factorId} submitLabel="Activer" />
        </>
      )}
      <SignOutLink onClick={() => void signOut()} />
    </AuthLayout>
  )
}

/** Connexions suivantes : saisir le code (sauf sur un appareil de confiance). */
function ChallengeTotp() {
  const { signOut } = useAuth()
  return (
    <AuthLayout title="Code de sécurité">
      <p className="text-muted">Ouvre ton application d'authentification et tape le code à 6 chiffres d'O'81.</p>
      <CodeForm submitLabel="Valider" />
      <p className="text-sm text-muted">
        Téléphone perdu ? Demande à un autre administrateur de réinitialiser ta double authentification (Paramètres →
        Utilisateurs).
      </p>
      <SignOutLink onClick={() => void signOut()} />
    </AuthLayout>
  )
}

/**
 * Saisie du code + « faire confiance à cet appareil ». Sans `factorId`, utilise le facteur déjà vérifié.
 * Réutilisé avant un changement de mot de passe (`onVerified`, sans proposition de confiance).
 */
export function CodeForm({
  factorId,
  submitLabel,
  offerTrust = true,
  onVerified,
}: {
  factorId?: string
  submitLabel: string
  offerTrust?: boolean
  onVerified?: () => void
}) {
  const { session, refreshMfa } = useAuth()
  const [code, setCode] = useState('')
  const [trust, setTrust] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!isCompleteTotpCode(code)) {
      setError('Le code contient 6 chiffres.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const id = factorId ?? (await authService.verifiedTotpFactorId())
      if (!id) throw new Error('Aucun facteur')
      await authService.verifyTotp(id, code)
      const userId = session?.user.id
      if (offerTrust && trust && userId) {
        // Échec possible (réseau) : la connexion reste valable, le code sera simplement redemandé la prochaine fois.
        try {
          saveTrustedDeviceToken(userId, await authService.trustThisDevice(deviceLabel(navigator.userAgent)))
        } catch {
          /* rien */
        }
      }
      onVerified?.()
      await refreshMfa()
    } catch (err) {
      setError(authErrorMessage(err))
      setCode('')
      setSubmitting(false)
    }
  }

  return (
    <form className="space-y-5" onSubmit={onSubmit} noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field
        label="Code à 6 chiffres"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        className="tabular text-center text-2xl tracking-[0.4em]"
        value={code}
        onChange={(e) => setCode(normalizeTotpCode(e.target.value))}
      />
      {offerTrust && (
        <Switch
          checked={trust}
          onChange={setTrust}
          label="Faire confiance à cet appareil"
          description={`Plus de code pendant ${MFA_TRUST_DAYS} jours sur cet appareil. À éviter sur un appareil partagé.`}
        />
      )}
      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? 'Vérification…' : submitLabel}
      </Button>
    </form>
  )
}

function SignOutLink({ onClick }: { onClick: () => void }) {
  return (
    <p className="text-center">
      <button type="button" className="text-sm text-muted underline underline-offset-4 hover:text-text" onClick={onClick}>
        Se déconnecter
      </button>
    </p>
  )
}
