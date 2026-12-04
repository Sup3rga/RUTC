import type { ReactNode } from 'react'

export default function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex items-center justify-between gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">{children}</h1>
      {actions && <div className="no-print flex gap-2">{actions}</div>}
    </div>
  )
}
