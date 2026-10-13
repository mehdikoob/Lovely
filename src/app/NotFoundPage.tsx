import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="space-y-3 py-12 text-center">
      <h1 className="text-4xl">Page introuvable</h1>
      <Link to="/" className="text-primary underline underline-offset-4">
        Retour à l'accueil
      </Link>
    </div>
  )
}
