import { Avatar, Chip, Input } from '@heroui/react'
import { Search } from 'lucide-react'

interface Props {
  competitionName?: string
  query: string
  onQuery: (q: string) => void
}

export default function TopBar({ competitionName, query, onQuery }: Props) {
  return (
    <header className="no-print sticky top-0 z-20 flex h-[76px] items-center gap-4 border-b border-divider bg-white px-10">
      <h2 className="text-xl font-semibold">Bienvenue, Admin</h2>
      {competitionName && <Chip variant="flat">{competitionName}</Chip>}
      <div className="flex-1" />
      <Input
        className="w-72"
        size="sm"
        variant="bordered"
        placeholder="Rechercher un participant"
        aria-label="Rechercher un participant"
        startContent={<Search size={16} />}
        value={query}
        onValueChange={onQuery}
      />
      <Avatar name="A" size="sm" classNames={{ base: 'bg-navy text-sand' }} />
    </header>
  )
}
