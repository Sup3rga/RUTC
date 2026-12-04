import { useEffect, useState } from 'react'
import { Pagination } from '@heroui/react'

export interface Paged<T> {
  slice: T[]
  page: number
  pages: number
  size: number
  total: number
  setPage: (n: number) => void
  setSize: (n: number) => void
}

/** Découpe une liste en pages. `resetKey` change -> retour à la page 1 (recherche, filtre…). */
export function usePaged<T>(items: T[], resetKey = '', initialSize = 15): Paged<T> {
  const [page, setPage] = useState(1)
  const [size, setSizeState] = useState(initialSize)
  useEffect(() => { setPage(1) }, [resetKey])
  const pages = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(page, pages)
  return {
    slice: items.slice((current - 1) * size, current * size),
    page: current, pages, size, total: items.length,
    setPage,
    setSize: (n) => { setSizeState(n); setPage(1) },
  }
}

export default function PaginationBar<T>({ paged }: { paged: Paged<T> }) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-sm text-default-500">{paged.total} résultat{paged.total > 1 ? 's' : ''}</span>
      {paged.pages > 1 && <Pagination size="sm" showControls page={paged.page} total={paged.pages} onChange={paged.setPage} />}
      <label className="flex items-center gap-2 text-sm text-default-500">
        Par page
        <select className="rounded-md border border-divider px-2 py-1 text-foreground" value={paged.size} onChange={(e) => paged.setSize(Number(e.target.value))}>
          {[10, 15, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </div>
  )
}
