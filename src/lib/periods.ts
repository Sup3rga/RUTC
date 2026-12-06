// Import / export des périodes d'inactivité (debut, fin) et des plafonds de matchs (debut, fin, qte_match).
import type { MatchLimit, OffPeriod } from '@/types'
import { cell, parseDateCell, readRows, saveRowsAsXlsx } from '@/lib/tabular'
import { slug } from '@/lib/slug'

export interface ImportReport<T> { accepted: T[]; rejected: string[] }

const sortByStart = <T extends { startDate: string }>(list: T[]) => list.sort((a, b) => a.startDate.localeCompare(b.startDate))

/** Lit un fichier avec les colonnes : debut, fin. */
export async function readOffPeriods(file: File): Promise<ImportReport<OffPeriod>> {
  const report: ImportReport<OffPeriod> = { accepted: [], rejected: [] }
  ;(await readRows(file)).forEach((row, i) => {
    const startDate = parseDateCell(cell(row, 'debut', 'début'))
    const endDate = parseDateCell(cell(row, 'fin'))
    if (!startDate || !endDate) report.rejected.push(`Ligne ${i + 2} : date de début ou de fin illisible`)
    else if (endDate < startDate) report.rejected.push(`Ligne ${i + 2} : la fin est avant le début`)
    else report.accepted.push({ startDate, endDate })
  })
  sortByStart(report.accepted)
  return report
}

/** Lit un fichier avec les colonnes : debut, fin, qte_match. */
export async function readMatchLimits(file: File): Promise<ImportReport<MatchLimit>> {
  const report: ImportReport<MatchLimit> = { accepted: [], rejected: [] }
  ;(await readRows(file)).forEach((row, i) => {
    const startDate = parseDateCell(cell(row, 'debut', 'début'))
    const endDate = parseDateCell(cell(row, 'fin'))
    const quantity = Number(String(cell(row, 'qte_match', 'qte match') ?? '').replace(',', '.'))
    if (!startDate || !endDate) report.rejected.push(`Ligne ${i + 2} : date de début ou de fin illisible`)
    else if (endDate < startDate) report.rejected.push(`Ligne ${i + 2} : la fin est avant le début`)
    else if (!isFinite(quantity) || quantity < 0 || String(cell(row, 'qte_match', 'qte match') ?? '').trim() === '') report.rejected.push(`Ligne ${i + 2} : qte_match invalide`)
    else report.accepted.push({ startDate, endDate, maxMatches: Math.round(quantity) })
  })
  sortByStart(report.accepted)
  return report
}

export const exportOffPeriods = (list: OffPeriod[], competitionName: string) =>
  saveRowsAsXlsx(list.map((p) => ({ debut: p.startDate, fin: p.endDate })), ['debut', 'fin'], 'Inactivité', `inactivite-${slug(competitionName)}.xlsx`)

export const exportMatchLimits = (list: MatchLimit[], competitionName: string) =>
  saveRowsAsXlsx(list.map((l) => ({ debut: l.startDate, fin: l.endDate, qte_match: l.maxMatches })), ['debut', 'fin', 'qte_match'], 'Dates', `dates-matchs-${slug(competitionName)}.xlsx`)
