import { z } from 'zod'

/** Invitation d'un administrateur : e-mail obligatoire, nom affiché facultatif. */
export const inviteUserSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Adresse e-mail invalide')),
  display_name: z.string().trim().max(60, '60 caractères maximum'),
})

export const displayNameSchema = z.string().trim().min(1, 'Nom obligatoire').max(60, '60 caractères maximum')
