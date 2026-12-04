import { Button } from '@heroui/react'
import { CalendarDays, ChevronLeft, ClipboardList, GitFork, KeyRound, LayoutDashboard, LogOut, Swords, Trophy, Users } from 'lucide-react'

export const TABS = [
  { name: 'Accueil', icon: LayoutDashboard },
  { name: 'Compétitions', icon: Trophy },
  { name: 'Participants', icon: Users },
  { name: 'Pools', icon: GitFork },
  { name: 'Planning', icon: CalendarDays },
  { name: 'Matchs', icon: Swords },
  { name: 'Rapports', icon: ClipboardList },
] as const

interface Props {
  tab: string
  onTab: (t: string) => void
  mini: boolean
  onToggle: () => void
  todo: number // matchs à jouer aujourd'hui ou avant
  onPassword: () => void
  onLogout: () => void
}

export default function Sidebar({ tab, onTab, mini, onToggle, todo, onPassword, onLogout }: Props) {
  const item = (active: boolean) =>
    `justify-start gap-3 text-slate-300 data-[hover=true]:bg-white/10 data-[hover=true]:text-white ${active ? 'bg-[#c8981a] text-navy data-[hover=true]:bg-[#c8981a] data-[hover=true]:text-navy font-bold' : ''} ${mini ? 'min-w-0 justify-center px-0' : ''}`

  return (
    <nav className={`no-print sticky top-0 flex h-screen flex-col gap-1 bg-navy p-3 text-white ${mini ? 'w-[76px]' : 'w-[260px]'}`}>
      <div className="mb-4 flex items-center gap-3 px-2 pt-3">
        <span className="size-[22px] shrink-0 rounded-full border-4 border-sand shadow-[inset_0_0_0_3px_#c8981a]" />
        {!mini && (
          <div className="leading-tight">
            <div className="text-lg font-semibold">RUTC Manager</div>
            <div className="text-xs text-slate-400">Gestion de compétition</div>
          </div>
        )}
      </div>

      <Button size="sm" variant="light" className="justify-start text-slate-400" onPress={onToggle} startContent={<ChevronLeft size={16} />}>
        {!mini && 'Réduire'}
      </Button>

      {!mini && <div className="mx-3 mb-1 mt-4 text-xs font-medium text-slate-500">Menu principal</div>}
      {TABS.map(({ name, icon: Icon }) => (
        <Button key={name} variant="light" className={item(tab === name)} onPress={() => onTab(name)} startContent={<Icon size={18} />}>
          {!mini && name}
          {!mini && name === 'Matchs' && todo > 0 && (
            <span className="ml-auto grid min-w-[22px] place-items-center rounded-full bg-pink-600 px-1.5 text-xs">{todo}</span>
          )}
        </Button>
      ))}

      <div className="flex-1" />
      {!mini && <div className="mx-3 mb-1 text-xs font-medium text-slate-500">Aide et paramètres</div>}
      <Button variant="light" className={item(false)} onPress={onPassword} startContent={<KeyRound size={18} />}>{!mini && 'Mot de passe'}</Button>
      <Button variant="light" className={item(false)} onPress={onLogout} startContent={<LogOut size={18} />}>{!mini && 'Déconnexion'}</Button>
    </nav>
  )
}
