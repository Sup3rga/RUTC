import { Button } from '@heroui/react'
import { Home, Scale, Trophy, Flag } from 'lucide-react'
import type { Status } from '../api'

/** Plein écran de fin de match : félicitations pour le gagnant, message neutre sinon. Le retour à l'accueil est toujours possible. */
export default function ResultScreen({ st, onHome }: { st: Status; onHome: () => void }) {
  const win = st.result === 'win'
  const draw = st.result === 'draw'
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-8 text-center">
      <span className={`grid size-36 place-items-center rounded-full ${win ? 'bg-secondary/15 text-secondary' : 'bg-default-100 text-default-500'}`}>
        {win ? <Trophy size={84} /> : draw ? <Scale size={84} /> : <Flag size={84} />}
      </span>
      {st.friendly && <span className="rounded-full bg-secondary/15 px-4 py-1 text-sm font-semibold text-secondary">Match amical</span>}
      {win ? (
        <>
          <h1 className="text-5xl font-extrabold text-primary">Félicitations</h1>
          <p className="text-3xl font-semibold text-secondary">{st.name}</p>
          <p className="max-w-xl text-xl text-default-600">Vous avez remporté ce match face à {st.opponentName}. Bravo pour cette victoire.</p>
        </>
      ) : draw ? (
        <>
          <h1 className="text-5xl font-extrabold text-primary">Match nul</h1>
          <p className="max-w-xl text-xl text-default-600">{st.name} et {st.opponentName} sont à égalité. Belle performance des deux côtés.</p>
        </>
      ) : (
        <>
          <h1 className="text-5xl font-extrabold text-primary">Match terminé</h1>
          <p className="max-w-xl text-xl text-default-600">{st.opponentName} remporte ce match. Merci pour votre participation, {st.name}.</p>
        </>
      )}
      <Button color="primary" size="lg" startContent={<Home size={18} />} onPress={onHome}>Retour à l’accueil</Button>
    </div>
  )
}
