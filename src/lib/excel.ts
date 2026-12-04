// Import des participants depuis un fichier Excel / CSV.
import * as XLSX from 'xlsx'
import type { Competition, CompetitionData, Participant } from '@/types'
import { generateId } from './factory'

export interface ImportResult {
  accepted: Participant[]
  rejected: { name: string; reason: string }[]
}

/** Colonnes attendues : code, nom, prenom, section, classe, label, level. */
export async function readParticipants(file: File, competition: Competition): Promise<ImportResult> {
  const workbook = XLSX.read(await file.arrayBuffer())
  const rows: any[] = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '' })
  const result: ImportResult = { accepted: [], rejected: [] }

  for (const row of rows) {
    const get = (key: string) =>
      String(Object.entries(row).find(([k]) => k.trim().toLowerCase() === key)?.[1] ?? '').trim()

    const lastName = get('nom')
    const firstName = get('prenom') || get('prénom')
    const displayName = `${firstName} ${lastName}`.trim() || get('code') || '(ligne vide)'

    // Label : tel que défini dans le fichier. S'il n'existe pas dans la compétition -> exclu.
    const rawLabel = get('label')
    const label = competition.labels.find((l) => l.toLowerCase() === rawLabel.toLowerCase()) ?? ''
    if (rawLabel && !label) {
      result.rejected.push({ name: displayName, reason: `label « ${rawLabel} » absent de la compétition` })
      continue
    }

    // Section : vide = première section ; sinon elle doit exister.
    const rawSection = get('section').toLowerCase()
    const section = rawSection
      ? competition.sections.find((s) => s.name.toLowerCase() === rawSection || s.id === rawSection)
      : competition.sections[0]
    if (!section) {
      result.rejected.push({ name: displayName, reason: `section « ${get('section')} » inconnue` })
      continue
    }

    result.accepted.push({
      id: generateId(),
      code: get('code'),
      lastName,
      firstName,
      sectionId: section.id,
      className: get('classe'),
      label,
      level: Number(get('level').replace(',', '.')) || 0,
      bonusPoints: 0,
    })
  }
  return result
}

/** Classeur Excel (.xlsx) du rapport de bonus : tous les participants, du plus gros bonus au plus petit. */
export function buildBonusWorkbook(data: CompetitionData): Uint8Array {
  const sectionName = (id: string) => data.competition.sections.find((s) => s.id === id)?.name || ''
  const rows = [...data.participants]
    .sort((a, b) => (b.bonusPoints || 0) - (a.bonusPoints || 0))
    .map((p, i) => ({
      Rang: i + 1,
      Code: p.code,
      Nom: p.lastName,
      Prénom: p.firstName,
      Section: sectionName(p.sectionId),
      Classe: p.className,
      Label: p.label,
      Bonus: p.bonusPoints || 0,
    }))
  const sheet = XLSX.utils.json_to_sheet(rows)
  sheet['!cols'] = [6, 10, 20, 20, 14, 12, 8, 8].map((wch) => ({ wch }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Bonus')
  return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }))
}
