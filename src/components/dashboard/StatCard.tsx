import type { LucideIcon } from 'lucide-react'
import { Card, CardBody } from '@heroui/react'

interface Props { label: string; value: number | string; hint: string; icon: LucideIcon; color: string }

export default function StatCard({ label, value, hint, icon: Icon, color }: Props) {
  return (
    <Card shadow="sm">
      <CardBody className="relative gap-1 p-5 pl-7">
        <span className="absolute left-4 top-5 h-9 w-1 rounded" style={{ background: color }} />
        <span className="absolute right-4 top-4 grid size-10 place-items-center rounded-xl" style={{ color, background: color + '1f' }}>
          <Icon size={20} />
        </span>
        <span className="text-default-500">{label}</span>
        <b className="text-4xl font-semibold tracking-tight">{value}</b>
        <small className="text-default-500">{hint}</small>
      </CardBody>
    </Card>
  )
}
