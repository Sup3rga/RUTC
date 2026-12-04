import { createSessionStore } from '@/lib/store'

/** Nombre de matchs par jour choisi pour chaque compétition (2 par défaut). */
const store = createSessionStore<{ perDay: Record<string, number> }>('rutc2.planner', { perDay: {} })

export const DEFAULT_PER_DAY = 2
export const getPerDay = (competitionId: string) => store.get().perDay[competitionId] || DEFAULT_PER_DAY
export const setPerDay = (competitionId: string, n: number) => store.set((s) => { s.perDay = { ...s.perDay, [competitionId]: Math.max(1, Math.round(n)) } })
export const usePerDay = (competitionId: string) => store.use().perDay[competitionId] || DEFAULT_PER_DAY
