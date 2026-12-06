// Lecture / écriture de petits tableaux Excel / CSV (périodes d'inactivité, plafonds de matchs).
import * as XLSX from 'xlsx'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFileBytes } from '@/lib/database'

const pad = (n: number) => String(n).padStart(2, '0')

/** Date d'une cellule -> AAAA-MM-JJ ('' si illisible). Accepte AAAA-MM-JJ, JJ/MM/AAAA et les dates Excel (numéros de série). */
export function parseDateCell(value: unknown): string {
  if (typeof value === 'number' && isFinite(value)) {
    const d = XLSX.SSF.parse_date_code(value)
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : ''
  }
  if (value instanceof Date && !isNaN(value.getTime())) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
  const text = String(value ?? '').trim()
  let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`
  return ''
}

/** Valeur d'une colonne (nom insensible à la casse, aux accents et aux espaces). */
export function cell(row: Record<string, unknown>, ...names: string[]): unknown {
  const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
  const wanted = names.map(clean)
  return Object.entries(row).find(([k]) => wanted.includes(clean(k)))?.[1]
}

/** Lignes de la première feuille d'un fichier .xlsx / .xls / .csv. */
export async function readRows(file: File): Promise<Record<string, unknown>[]> {
  const workbook = XLSX.read(await file.arrayBuffer())
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '' })
}

/** Demande un emplacement puis écrit un classeur .xlsx. Retourne le chemin choisi ('' si annulé). */
export async function saveRowsAsXlsx(rows: Record<string, string | number>[], header: string[], sheetName: string, defaultName: string): Promise<string> {
  const path = await save({ defaultPath: defaultName, filters: [{ name: 'Excel', extensions: ['xlsx'] }] })
  if (!path) return ''
  const sheet = XLSX.utils.json_to_sheet(rows, { header })
  sheet['!cols'] = header.map(() => ({ wch: 14 }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, sheetName)
  await writeFileBytes(path, new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' })))
  return path
}
