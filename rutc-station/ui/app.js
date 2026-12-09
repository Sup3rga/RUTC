// Barre de RUTC Station : adresse du serveur, choix du nom, attente du lancement + compte à rebours, puis barre du bas (minuteur + Valider).
const { invoke } = window.__TAURI__.core
const { listen } = window.__TAURI__.event
const $ = (id) => document.getElementById(id)
const VIEWS = ['setup', 'select', 'wait', 'run']

let phase = ''            // setup | select | wait | prep | play
let configured = false
let participants = []
let st = null             // dernier état reçu du bureau
let stAt = 0              // instant de réception (le minuteur est prolongé localement entre deux réponses)
let polling = false
let checking = false
let selectTimer = null

function show(view) { VIEWS.forEach((v) => $('view-' + v).classList.toggle('hidden', v !== view)) }
async function setView(mode) { try { await invoke('set_view', { mode }) } catch (e) { /* ignoré */ } }
const mmss = (s) => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') }
function setMessage(text, kind) { const m = $('message'); m.textContent = text || ''; m.className = 'message ' + (kind || '') }

/* ---------- 1. ordinateur central ---------- */
async function showSetup() {
  phase = 'setup'; show('setup'); await setView('full')
  const c = await invoke('config')
  $('ip').value = c.ip || ''; $('port').value = c.ip ? c.port : ''
  $('setup-error').textContent = ''
  $('cancel-server').classList.toggle('hidden', !configured)
  $('ip').focus()
}
$('save-server').onclick = async () => {
  try {
    const p = $('port').value.trim()
    await invoke('set_server', { ip: $('ip').value, port: p ? Number(p) : null })
    configured = true; goSelect()
  } catch (e) { $('setup-error').textContent = String(e) }
}
$('cancel-server').onclick = () => goSelect()
$('change-server').onclick = () => showSetup()

/* ---------- 2. choix du nom ---------- */
async function goSelect(info) {
  phase = 'select'; st = null
  clearInterval(selectTimer)
  show('select'); await setView('full')
  $('select-info').textContent = info || ''
  await loadList()
  selectTimer = setInterval(() => { if (phase === 'select') loadList() }, 3000)
}
async function loadList() {
  try { participants = await invoke('participants'); $('select-error').textContent = '' }
  catch (e) { $('select-error').textContent = String(e); participants = [] }
  renderList()
}
function renderList() {
  const q = $('filter').value.trim().toLowerCase()
  const ul = $('list'); ul.innerHTML = ''
  participants.filter((p) => p.name.toLowerCase().includes(q)).forEach((p) => {
    const li = document.createElement('li')
    if (p.taken) li.classList.add('taken')
    const name = document.createElement('span'); name.textContent = p.name
    const info = document.createElement('small'); info.textContent = p.taken ? 'déjà choisi' : (p.time || '')
    li.append(name, info)
    if (!p.taken) li.onclick = () => choose(p)
    ul.append(li)
  })
  if (!ul.children.length && !$('select-error').textContent) ul.innerHTML = '<li style="cursor:default">Aucun participant disponible pour le moment.</li>'
}
$('filter').oninput = renderList
$('refresh').onclick = loadList

async function choose(p) {
  try {
    await invoke('seat', { matchId: p.matchId, competitionId: p.competitionId, side: p.side, name: p.name })
    clearInterval(selectTimer)
    $('wait-name').textContent = p.name
    st = null; phase = 'wait'; show('wait'); setMessage('', '')
    poll()
  } catch (e) { $('select-error').textContent = String(e); loadList() }
}

/* ---------- 3 et 4. attente, compte à rebours, épreuve ---------- */
async function leave() { await invoke('leave').catch(() => {}) }
$('change').onclick = async () => { await leave(); goSelect() }

async function poll() {
  if (polling || !['wait', 'prep', 'play'].includes(phase)) return
  polling = true
  try {
    st = await invoke('status'); stAt = Date.now()
    if (st.done) { await leave(); return goSelect('Le match est terminé. Vous pouvez choisir un autre nom.') }
    if (!st.seated) { await leave(); return goSelect('Votre place n’est plus réservée : choisissez à nouveau votre nom.') }
  } catch (e) {
    const msg = String(e)
    if (msg.includes('Match introuvable')) { await leave(); return goSelect(msg) }
    setMessage(msg, 'bad')
  } finally { polling = false }
  render()
}

function prepLeft() {
  const prep = st?.timer?.prep
  return prep > 0 ? prep - (Date.now() - stAt) / 1000 : 0
}

/** Décide de la phase à partir du dernier état, et dessine. Appelée à chaque réponse du bureau et toutes les 100 ms. */
function render() {
  if (!st || !['wait', 'prep', 'play'].includes(phase)) return
  const prep = prepLeft()
  const next = st.started ? (prep > 0 ? 'prep' : 'play') : 'wait'
  if (next !== phase) {
    phase = next
    if (phase === 'play') { show('run'); setView('play'); setMessage('Faites votre test, puis cliquez sur Valider.', '') }
    else { show('wait'); setView('full') }
  }

  if (phase === 'wait' || phase === 'prep') {
    $('wait-name').textContent = st.name
    $('wait-opponent').textContent = st.needsOpponent ? (st.opponentReady ? `Adversaire : ${st.opponentName} ✓` : `En attente de l’adversaire (${st.opponentName})…`) : ''
    $('change').classList.toggle('hidden', !st.canChange || phase === 'prep')
    const big = $('wait-big')
    if (phase === 'prep') {
      big.className = 'big'; big.textContent = String(Math.max(1, Math.ceil(prep)))
      $('wait-text').textContent = 'Préparez-vous…'
    } else {
      big.className = 'big small'; big.textContent = st.needsOpponent && !st.opponentReady ? '⏳' : '✔'
      $('wait-text').textContent = st.needsOpponent && !st.opponentReady ? 'En attente de l’adversaire.' : 'Prêt. En attente du lancement de la partie par l’organisateur…'
    }
    return
  }

  // play
  $('who').textContent = st.name
  const t = st.timer
  const part = t?.part === 2 ? 2 : 1
  let left = t ? t.left : 0
  if (t?.running) left = Math.max(0, left - (Date.now() - stAt) / 1000)
  const timer = $('timer')
  timer.textContent = mmss(Math.ceil(left))
  timer.classList.toggle('low', left <= 10 && (t?.running || left === 0))
  timer.classList.toggle('paused', !!t && !t.running)
  $('timer-part').textContent = t ? `PARTIE ${part}${t.running ? '' : ' · EN PAUSE'}` : ''
  if (part === 1) {
    const session = st.sessionSeconds > 0 ? ` · test de ${st.sessionSeconds} s` : ''
    $('counter').textContent = st.p1Filled >= st.p1Total ? `Partie 1 : ${st.p1Total}/${st.p1Total} séances enregistrées` : `Séance ${st.p1Filled + 1} / ${st.p1Total}${session}`
  } else {
    $('counter').textContent = st.p2Filled ? 'Partie 2 : score enregistré' : 'Partie 2 · votre test final'
  }
  $('validate').disabled = checking || (part === 1 ? st.p1Filled >= st.p1Total : st.p2Filled)
}

$('validate').onclick = async () => {
  checking = true; $('validate').disabled = true
  setMessage('Lecture du résultat…', '')
  try { await invoke('check') } catch (e) { setMessage(String(e), 'bad'); checking = false; render() }
}
listen('check:result', (event) => {
  const r = event.payload
  checking = false
  if (r.ok) setMessage(`${r.wpm} WPM enregistré ✓`, 'ok')
  else setMessage(r.message, 'bad')
  poll()
})

setInterval(poll, 700)
setInterval(render, 100)

/* ---------- démarrage ---------- */
;(async () => {
  const c = await invoke('config')
  configured = c.configured
  configured ? goSelect() : showSetup()
})()
