import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ROUTES } from '@/app/routes'
import { Alert, Button, Field, FullScreenLoader } from '@/components/ui'
import { fieldErrors, newPasswordSchema, type FieldErrors, type NewPasswordInput } from '@/domain/schemas/auth'
import { updatePassword } from '@/services/auth.service'
import { useAuth } from './AuthContext'
import { AuthLayout } from './AuthLayout'
import { authErrorMessage } from './authErrors'
import { CodeForm } from './MfaPage'

/** Arrivée depuis le lien e-mail : Supabase ouvre une session de récupération. */
export function ResetPasswordPage() {
  const { status, endPasswordRecovery } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState<NewPasswordInput>({ password: '', confirm: '' })
  const [errors, setErrors] = useState<FieldErrors<NewPasswordInput>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Compte protégé par la double authentification : Supabase exige le code avant de changer le mot de passe.
  const [needsCode, setNeedsCode] = useState(false)

  if (status === 'loading') return <FullScreenLoader />

  if (status === 'signed_out') {
    return (
      <AuthLayout title="Lien expiré">
        <Alert tone="danger">Ce lien de réinitialisation est invalide ou a expiré.</Alert>
        <p className="text-center">
          <Link to={ROUTES.forgotPassword} className="text-sm text-muted underline underline-offset-4 hover:text-text">
            Demander un nouveau lien
          </Link>
        </p>
      </AuthLayout>
    )
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = newPasswordSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      await updatePassword(parsed.data.password)
      endPasswordRecovery()
      navigate(ROUTES.home, { replace: true })
    } catch (err) {
      if ((err as { code?: unknown } | null)?.code === 'insufficient_aal') setNeedsCode(true)
      else setFormError(authErrorMessage(err))
      setSubmitting(false)
    }
  }

  if (needsCode) {
    return (
      <AuthLayout title="Code de sécurité">
        <p className="text-muted">Avant de changer le mot de passe, tape le code à 6 chiffres de ton application d'authentification.</p>
        <CodeForm
          submitLabel="Valider"
          offerTrust={false}
          onVerified={() => {
            setNeedsCode(false)
            setFormError(null)
          }}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Nouveau mot de passe">
      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field
          label="Nouveau mot de passe"
          type="password"
          autoComplete="new-password"
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
        />
        <Field
          label="Confirmation"
          type="password"
          autoComplete="new-password"
          value={values.confirm}
          error={errors.confirm}
          onChange={(e) => setValues((v) => ({ ...v, confirm: e.target.value }))}
        />
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </form>
    </AuthLayout>
  )
}
