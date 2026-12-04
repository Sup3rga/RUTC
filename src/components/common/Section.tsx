import type { ReactNode } from 'react'
import { Card, CardBody } from '@heroui/react'

/** Bloc avec titre : utilisé pour regrouper des réglages. */
export default function Section({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-6 ${className}`}>
      {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
      <Card shadow="sm"><CardBody className="gap-4 p-5">{children}</CardBody></Card>
    </section>
  )
}
