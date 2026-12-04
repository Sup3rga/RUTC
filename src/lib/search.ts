import type { Participant } from '@/types'

/** Le participant correspond-il à la recherche (code, nom, prénom, classe, label) ? */
export const participantMatches = (p: Participant | undefined, query: string) => {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return !!p && `${p.code} ${p.lastName} ${p.firstName} ${p.firstName} ${p.className} ${p.label}`.toLowerCase().includes(q)
}
