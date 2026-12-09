// Barre du haut de RUTC Station : configuration du serveur, choix du nom, bouton « Valider » + compteur.
const { invoke } = window.__TAURI__.core
const { listen } = window.__TAURI__.event
const $ = (id) => document.getElementById(id)
const views = ['setup', 'select', 'run']
let poll = null
let participants = []
let configured = false

function show(name) {
  views.forEach((v) => $('view-' + v).classList.toggle('hidden', v !== name))
  clearInterval(poll)
  poll = null
}

/* ---------- 1. serveur ---------- */
function showSetup() {
  show('setup')
  $('setup-error').textContent = ''
  $('cancel-link').classList.toggle('hidden', !configured)
  $('link').focus()
}
$('save-link').onclick = async () => {
  try { await invoke('set_server', { link: $('link').value }); configured = true; $('link').value = ''; showSelect() }
  catch (e) { $('setup-error').textContent = String(e) }
}
$('cancel-link').onclick = () => showSelect()
$('change-server').onclick = () => showSetup()

/* ---------- 2. choix du nom ---------- */
async function showSelect() {
  show('select')
  await invoke('deselect').catch(() => {}) // barre en plein écran, libère un éventuel verrou
  await loadList()
  poll = setInterval(loadList, 5000)
}
async function loadList() {
  try { participants = await invoke('participants'); $('select-error').textContent = '' }
  catch (e) { $('select-error').textContent = String(e); participants = [] }
  renderList()
}
function renderList() {
  const q = $('filter').value.trim().toLowerCase()
  const ul = $('list')
  ul.innerHTML = ''
  participants.filter((p) => p.name.toLowerCase().includes(q)).forEach((p) => {
    const li = document.createElement('li')
    if (p.busy) li.classList.add('busy')
    const name = document.createElement('span'); name.textContent = p.name
    const info = document.createElement('small'); info.textContent = (p.time || '') + (p.busy ? ' · occupé' : '')
    li.append(name, info)
    if (!p.busy) li.onclick = () => choose(p)
    ul.append(li)
  })
  if (!ul.children.length && !$('select-error').textContent) ul.innerHTML = '<li style="cursor:default">Aucun participant disponible pour le moment.</li>'
}
$('filter').oninput = renderList
$('refresh').onclick = loadList

async function choose(p) {
  try {
    await invoke('select', { matchId: p.matchId, competitionId: p.competitionId, side: p.side, name: p.name })
    showRun(p.name)
  } catch (e) { $('select-error').textContent = String(e) }
}

/* ---------- 3. épreuve ---------- */
function setMessage(text, kind) { const m = $('message'); m.textContent = text || ''; m.className = 'message ' + (kind || '') }

async function refreshStatus() {
  try {
    const s = await invoke('status')
    $('counter').textContent = s.filled >= s.total ? `Terminé ${s.total}/${s.total}` : `Score ${s.filled + 1} / ${s.total}`
    if (s.done) setMessage('Match validé : saisie terminée.', 'bad')
    else if (s.busy) setMessage('Match occupé par un autre appareil.', 'bad')
    $('validate').disabled = s.done || s.filled >= s.total
  } catch (e) { setMessage(String(e), 'bad') }
}
function showRun(name) {
  show('run')
  $('who').textContent = name
  $('counter').textContent = ''
  setMessage('Faites votre test, puis cliquez sur Valider.', '')
  $('validate').disabled = false
  refreshStatus()
  poll = setInterval(refreshStatus, 3000)
}
$('validate').onclick = async () => {
  $('validate').disabled = true
  setMessage('Lecture du résultat…', '')
  try { await invoke('check') } catch (e) { setMessage(String(e), 'bad'); $('validate').disabled = false }
}
$('change').onclick = () => showSelect()

listen('check:result', (event) => {
  const r = event.payload
  if (r.ok) setMessage(`${r.wpm} WPM enregistré`, 'ok')
  else setMessage(r.message, 'bad')
  refreshStatus()
})

/* ---------- démarrage ---------- */
;(async () => {
  const c = await invoke('config')
  configured = c.configured
  configured ? showSelect() : showSetup()
})()
