import { z } from 'zod'

const envSchema = z.object({
  VITE_SUPABASE_URL: z.url({ message: 'VITE_SUPABASE_URL manquante ou invalide' }),
  VITE_SUPABASE_ANON_KEY: z.string().min(20, 'VITE_SUPABASE_ANON_KEY manquante'),
})

const parsed = envSchema.safeParse(import.meta.env)

if (!parsed.success) {
  throw new Error(
    `Configuration invalide — copier .env.example en .env.local.\n${parsed.error.issues
      .map((i) => `• ${i.message}`)
      .join('\n')}`,
  )
}

export const env = parsed.data
