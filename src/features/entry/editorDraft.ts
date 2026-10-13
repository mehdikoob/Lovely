/**
 * Brouillon de la commande en cours, sauvegardé à chaque modification (IndexedDB).
 * Une coupure réseau, un rechargement ou une fermeture d'onglet ne perd pas la saisie.
 */
import { createStore, del, get, set, type UseStore } from 'idb-keyval'
import type { EditorState } from './editor'

let store: UseStore | null = null
const db = () => (store ??= createStore('lovelyfood81-drafts', 'editor'))
const key = (serviceDate: string) => `order:${serviceDate}`

export async function loadEditorDraft(serviceDate: string): Promise<EditorState | undefined> {
  try {
    return await get<EditorState>(key(serviceDate), db())
  } catch {
    return undefined
  }
}

export async function saveEditorDraft(serviceDate: string, state: EditorState | null): Promise<void> {
  try {
    if (state && state.lines.length > 0) await set(key(serviceDate), state, db())
    else await del(key(serviceDate), db())
  } catch {
    // Stockage indisponible (navigation privée) : la saisie reste en mémoire.
  }
}
