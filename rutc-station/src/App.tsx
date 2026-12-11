// RUTC Station : onglets Participant / Serveur, attente + compte à rebours, puis barre du bas pendant l'épreuve.
// La Station ne décide de rien : tout vient de l'état du Manager (`status`), relu en continu.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Tab, Tabs } from '@heroui/react'
import { Handshake, Server, Users } from 'lucide-react'
import { check, getConfig, getFriendly, getStatus, leave, onCheckResult, seat, setView, type FriendlyState, type Participant, type Status } from './api'
import { computeTimer, useMonotonicSeconds, useNow } from './timer'
import Brand from './components/Brand'
import ParticipantPicker from './components/ParticipantPicker'
import ServerForm from './components/ServerForm'
import WaitScreen from './components/WaitScreen'
import ResultScreen from './components/ResultScreen'
import FriendlyTab from './components/FriendlyTab'
import RunBar, { type Message } from './components/RunBar'

const POLL_MS = 400

export default function App() {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [tab, setTab] = useState<'participant' | 'friendly' | 'server'>('participant')
  const [friendly, setFriendly] = useState<FriendlyState | null>(null)
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')
  const [chosen, setChosen] = useState<Participant | null>(null)
  const [st, setSt] = useState<Status | null>(null)
  const stAt = useRef(0)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const now = useNow(100)

  useEffect(() => { void getConfig().then((c) => { setConfigured(c.configured); if (!c.configured) setTab('server') }) }, [])

  /** Retour à la liste des noms. */
  const goSelect = useCallback(async (text = '') => {
    setChosen(null); setSt(null); setMessage(null); setChecking(false); setInfo(text); setError('')
    await leave()
  }, [])

  const choose = async (p: Participant) => {
    try { await seat(p); setError(''); setInfo(''); setSt(null); setMessage(null); setChosen(p) }
    catch (e) { setError(String(e)) }
  }

  /* ---------- lecture de l'état du Manager ---------- */
  const polling = useRef(false)
  const poll = useCallback(async () => {
    if (polling.current) return
    polling.current = true
    try {
      const s = await getStatus()
      // Match terminé : écran de résultat (félicitations pour le gagnant). Le Manager libère les places à la validation, donc on teste `done` avant `seated`.
      if (s.done) { stAt.current = Date.now(); setSt(s); return }
      if (!s.seated) return void goSelect('Votre place n’est plus réservée : choisissez à nouveau votre nom.')
      stAt.current = Date.now(); setSt(s)
    } catch (e) {
      const text = String(e)
      if (text.includes('Match introuvable')) void goSelect(text)
      else setMessage({ kind: 'bad', text })
    } finally { polling.current = false }
  }, [goSelect])

  const finished = !!st?.done
  useEffect(() => {
    if (!chosen || finished) return
    void poll()
    const id = setInterval(poll, POLL_MS)
    return () => clearInterval(id)
  }, [chosen, finished, poll])

  /* ---------- matchs amicaux : état de la salle d'attente (accueil seulement) ---------- */
  const refreshFriendly = useCallback(async () => {
    try { setFriendly(await getFriendly()) } catch { /* Manager injoignable : l'onglet Participant affiche l'erreur */ }
  }, [])
  useEffect(() => {
    if (chosen || configured !== true) return
    void refreshFriendly()
    const id = setInterval(refreshFriendly, 1500)
    return () => clearInterval(id)
  }, [chosen, configured, refreshFriendly])
  // Invitation acceptée : le Manager a créé le match et installé les deux postes, on le rejoint.
  useEffect(() => { if (friendly?.matched && !chosen) void choose(friendly.matched) }, [friendly?.matched?.matchId, chosen]) // eslint-disable-line react-hooks/exhaustive-deps
  // Option désactivée pendant qu'on est sur l'onglet : retour à Participant.
  useEffect(() => { if (tab === 'friendly' && friendly && !friendly.enabled) setTab('participant') }, [tab, friendly])

  useEffect(() => {
    const un = onCheckResult((r) => {
      setChecking(false)
      setMessage(r.ok ? { kind: 'ok', text: `${r.wpm} WPM enregistré` } : { kind: 'bad', text: r.message || 'Échec.' })
      void poll()
    })
    return () => { void un.then((f) => f()) }
  }, [poll])

  /* ---------- phase et minuteur, recalculés à chaque image ---------- */
  const view = st ? computeTimer(st, stAt.current, now) : null
  const prepLeft = view?.prepLeft ?? 0
  const phase = !chosen || !st ? 'select' : st.done ? 'result' : !st.started ? 'wait' : prepLeft > 0 ? 'prep' : 'play'
  const timerKey = `${view?.part}:${st?.timer?.endAt ?? st?.timer?.prepAt ?? ''}`
  const seconds = useMonotonicSeconds(view?.left ?? 0, !!view?.running && phase === 'play', `run:${view?.part}`)
  const prepShown = useMonotonicSeconds(prepLeft, phase === 'prep', `prep:${timerKey}`)

  // Disposition de la fenêtre : Monkeytype visible seulement pendant l'épreuve.
  const mode = phase === 'play' ? 'play' : 'full'
  useEffect(() => { void setView(mode) }, [mode])
  // Nouveau départ de partie : on efface l'ancien message.
  useEffect(() => { if (phase !== 'play') setMessage((m) => (m?.kind === 'bad' && phase === 'wait' ? null : m)) }, [phase])

  const validate = async () => {
    setChecking(true); setMessage({ kind: 'info', text: 'Lecture du résultat…' })
    try { await check() } catch (e) { setChecking(false); setMessage({ kind: 'bad', text: String(e) }) }
  }

  /* ---------- affichage ---------- */
  if (phase === 'result' && st) return <ResultScreen st={st} onHome={() => goSelect()} />
  if (phase === 'play' && st) return <RunBar st={st} view={view} seconds={seconds} checking={checking} message={message} onValidate={validate} />
  if ((phase === 'wait' || phase === 'prep') && st) {
    return <WaitScreen st={st} prepLeft={prepLeft} prepShown={prepShown} onChange={() => goSelect()} />
  }
  if (chosen) return <div className="grid h-full place-items-center text-default-500">Connexion à l’ordinateur central…</div>

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-[76px] shrink-0 items-center bg-navy px-8 text-white"><Brand /></header>
      <main className="flex-1 overflow-auto p-8">
        <div className="mx-auto max-w-6xl">
          <Tabs aria-label="Navigation" color="primary" variant="solid" selectedKey={tab} onSelectionChange={(k) => setTab(k as 'participant' | 'friendly' | 'server')}
            classNames={{ panel: 'px-0 pt-4' }}>
            <Tab key="participant" title={<span className="flex items-center gap-2"><Users size={16} />Participant</span>}>
              {configured === false
                ? <p className="text-default-600">Configurez d’abord l’adresse de l’ordinateur central dans l’onglet Serveur.</p>
                : <ParticipantPicker info={info} error={error} onChoose={choose} />}
            </Tab>
            {friendly?.enabled ? (
              <Tab key="friendly" title={<span className="flex items-center gap-2"><Handshake size={16} />Match amical</span>}>
                <FriendlyTab state={friendly} onRefresh={refreshFriendly} />
              </Tab>
            ) : null}
            <Tab key="server" title={<span className="flex items-center gap-2"><Server size={16} />Serveur</span>}>
              <ServerForm onSaved={() => { setConfigured(true); setTab('participant') }} />
            </Tab>
          </Tabs>
        </div>
      </main>
    </div>
  )
}
