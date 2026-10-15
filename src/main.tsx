import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/700.css'
import './styles/index.css'
import { App } from './app/App'
import { reloadForNewVersion } from './lib/staleBundle'

// Fichier d'une ancienne version introuvable (préchargement Vite) : on recharge pour la nouvelle.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
