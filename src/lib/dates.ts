import type { Competition } from '@/types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Date locale -> AAAA-MM-JJ */
export const toIsoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export const currentDate = () => toIsoDate(new Date())

/** AAAA-MM-JJ -> "12 décembre 2026" */
export const formatDate = (iso?: string) =>
  iso ? new Date(iso + 'T00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'

/** AAAA-MM -> "décembre 2026" */
export const formatMonth = (yearMonth: string) =>
  new Date(yearMonth + '-01T00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })

/** Ajoute `n` jours calendaires à une date AAAA-MM-JJ. */
export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00')
  d.setDate(d.getDate() + n)
  return toIsoDate(d)
}

/** Le jour tombe-t-il dans une période d'inactivité ? */
export const isInactiveDay = (competition: Competition, iso: string) =>
  competition.inactivePeriods.some((period) => period.startDate && period.endDate && iso >= period.startDate && iso <= period.endDate)

/** Le jour est-il un samedi ou dimanche ? */
export const isWeekend = (iso: string) => {
  const day = new Date(iso + 'T00:00').getDay()
  return day === 0 || day === 6
}

/** Jours disponibles = début..fin sans les périodes d'inactivité ni les week-ends (MCA 5). */
export function availableDays(competition: Competition): string[] {
  const out: string[] = []
  if (!competition.startDate || !competition.endDate) return out
  for (let t = new Date(competition.startDate + 'T00:00'); t <= new Date(competition.endDate + 'T00:00'); t.setDate(t.getDate() + 1)) {
    const iso = toIsoDate(t)
    if (!isInactiveDay(competition, iso) && !isWeekend(iso)) out.push(iso)
  }
  return out
}
