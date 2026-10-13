import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ROUTES } from '@/app/routes'
import { Alert, Button, Field } from '@/components/ui'
import { fieldErrors, loginSchema, type FieldErrors, type LoginInput } from '@/domain/schemas/auth'
import { signIn } from '@/services/auth.service'
import { AuthLayout } from './AuthLayout'
import { authErrorMessage } from './authErrors'

export function LoginPage() {
  const [values, setValues] = useState<LoginInput>({ email: '', password: '' })
  const [errors, setErrors] = useState<FieldErrors<LoginInput>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = loginSchema.safeParse(values)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      await signIn(parsed.data.email, parsed.data.password)
      // La redirection est faite par <PublicOnly> dès que la session est active.
    } catch (err) {
      setFormError(authErrorMessage(err))
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Connexion">
      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field
          label="E-mail"
          type="email"
          autoComplete="username"
          inputMode="email"
          value={values.email}
          error={errors.email}
          onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
        />
        <Field
          label="Mot de passe"
          type="password"
          autoComplete="current-password"
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
        />
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Connexion…' : 'Se connecter'}
        </Button>
        <p className="text-center">
          <Link to={ROUTES.forgotPassword} className="text-sm text-muted underline underline-offset-4 hover:text-text">
            Mot de passe oublié ?
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}
