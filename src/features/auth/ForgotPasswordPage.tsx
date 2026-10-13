import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ROUTES } from '@/app/routes'
import { Alert, Button, Field } from '@/components/ui'
import { fieldErrors, passwordResetRequestSchema } from '@/domain/schemas/auth'
import { requestPasswordReset } from '@/services/auth.service'
import { AuthLayout } from './AuthLayout'
import { authErrorMessage } from './authErrors'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = passwordResetRequestSchema.safeParse({ email })
    if (!parsed.success) {
      setError(fieldErrors(parsed.error).email)
      return
    }
    setError(undefined)
    setSubmitting(true)
    try {
      await requestPasswordReset(parsed.data.email, `${window.location.origin}${ROUTES.resetPassword}`)
      setSent(true)
    } catch (err) {
      setFormError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Mot de passe oublié">
      {sent ? (
        <Alert tone="success">
          Si un compte existe pour cette adresse, un e-mail contenant un lien de réinitialisation vient d'être envoyé.
        </Alert>
      ) : (
        <form className="space-y-5" onSubmit={onSubmit} noValidate>
          <p className="text-sm text-muted">Indique ton e-mail : tu recevras un lien pour choisir un nouveau mot de passe.</p>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <Field
            label="E-mail"
            type="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            error={error}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Envoi…' : 'Envoyer le lien'}
          </Button>
        </form>
      )}
      <p className="text-center">
        <Link to={ROUTES.login} className="text-sm text-muted underline underline-offset-4 hover:text-text">
          Retour à la connexion
        </Link>
      </p>
    </AuthLayout>
  )
}
