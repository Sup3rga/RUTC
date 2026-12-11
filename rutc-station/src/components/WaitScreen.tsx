import { Button, Chip, CircularProgress } from '@heroui/react'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import type { Status } from '../api'
import { PREP_SECONDS } from '../timer'

interface Props {
  st: Status
  /** Secondes avant le départ (> 0 : compte à rebours de préparation). */
  prepLeft: number
  /** Chiffre affiché au centre du compte à rebours (jamais croissant). */
  prepShown: number
  onChange: () => void
}

/** Plein écran : attente de l'adversaire, attente du lancement, compte à rebours de 5 s. */
export default function WaitScreen({ st, prepLeft, prepShown, onChange }: Props) {
  const prep = prepLeft > 0
  const waitingOpponent = st.needsOpponent && !st.opponentReady
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-8 text-center">
      {st.friendly && <Chip color="secondary" variant="flat">Match amical</Chip>}
      <h1 className="text-4xl font-bold text-primary">{st.name}</h1>
      {st.needsOpponent && (
        <Chip size="lg" variant="flat" color={st.opponentReady ? 'success' : 'default'}
          startContent={st.opponentReady ? <CheckCircle2 size={16} /> : <CircularProgress aria-label="Attente de l’adversaire" size="sm" isIndeterminate classNames={{ svg: 'size-5' }} />}>
          {st.opponentReady ? `Adversaire : ${st.opponentName}` : `En attente de l’adversaire (${st.opponentName})`}
        </Chip>
      )}

      {prep ? (
        <>
          <CircularProgress aria-label="Compte à rebours avant le départ" color="secondary" strokeWidth={3}
            value={Math.min(100, (prepLeft / PREP_SECONDS) * 100)} showValueLabel valueLabel={String(Math.max(1, prepShown))}
            classNames={{ svg: 'size-[min(46vh,46vw)]', value: 'text-[min(22vh,22vw)] font-extrabold text-secondary tabular-nums' }} />
          <p className="text-2xl font-semibold text-primary">Préparez-vous…</p>
        </>
      ) : (
        <>
          {waitingOpponent
            ? <CircularProgress aria-label="En attente" color="secondary" size="lg" isIndeterminate classNames={{ svg: 'size-24' }} />
            : <CheckCircle2 className="text-success" size={96} />}
          <p className="text-2xl font-semibold text-primary">
            {waitingOpponent ? 'En attente de l’adversaire.' : 'Prêt. En attente du lancement de la partie par l’organisateur…'}
          </p>
        </>
      )}

      {st.canChange && !prep && <Button variant="bordered" startContent={<ArrowLeft size={16} />} onPress={onChange}>{st.friendly ? 'Retour à l’accueil' : 'Changer de nom'}</Button>}
    </div>
  )
}
