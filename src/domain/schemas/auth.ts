import { z } from 'zod'

export const PASSWORD_MIN_LENGTH = 8

const emailField = z
  .string()
  .trim()
  .min(1, { error: 'Adresse e-mail requise' })
  .pipe(z.email({ error: 'Adresse e-mail invalide' }))

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, { error: 'Mot de passe requis' }),
})

export const passwordResetRequestSchema = z.object({
  email: emailField,
})

export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, { error: `Au moins ${PASSWORD_MIN_LENGTH} caractères` }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: 'Les mots de passe ne correspondent pas',
  })

export type LoginInput = z.infer<typeof loginSchema>
export type NewPasswordInput = z.infer<typeof newPasswordSchema>

/** Erreurs de validation par champ (premier message de chaque champ). */
export type FieldErrors<T> = Partial<Record<keyof T, string>>

export function fieldErrors<T>(error: z.ZodError<T>): FieldErrors<T> {
  const out: FieldErrors<T> = {}
  for (const issue of error.issues) {
    const key = issue.path[0] as keyof T | undefined
    if (key !== undefined && out[key] === undefined) out[key] = issue.message
  }
  return out
}
