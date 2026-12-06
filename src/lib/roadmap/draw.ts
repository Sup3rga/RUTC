// Dessin du roadmap d'une catégorie sur un canvas (écran, impression, export PNG).
// Disposition : l'étape finale au centre, les sous-arbres alternent à gauche / à droite,
// les pools de départ (feuilles) sont alignés sur le bord extérieur.
import type { RoadmapNode } from './tree'

const FONT = "'Geist Variable', system-ui, -apple-system, 'Segoe UI', sans-serif"
export type DrawMode = 'screen' | 'print'
// Écran : spacieux (zoomable). Impression : boîtes compactes, disposition verticale (pools en largeur) pour rester lisible sur Letter / Legal.
let W = 380, HEAD = 30, ROW = 30, CAPTION = 18, GAP_X = 70, GAP_Y = 26, MARGIN = 40, TITLE_H = 90
let RANK_W = 30, STAT_W = 26, PTS_W = 52, STATS_TOTAL = 156, SCALE = 2, K = 1
let TROPHY_MAX_H = 170, TROPHY_MAX_W = 220, COMPACT = false
function useStyle(mode: DrawMode) {
  COMPACT = mode === 'print'
  ;({ W, HEAD, ROW, CAPTION, GAP_X, GAP_Y, MARGIN, TITLE_H, RANK_W, STAT_W, PTS_W, SCALE, K, TROPHY_MAX_H, TROPHY_MAX_W } = COMPACT
    ? { W: 290, HEAD: 26, ROW: 24, CAPTION: 16, GAP_X: 14, GAP_Y: 20, MARGIN: 20, TITLE_H: 70, RANK_W: 24, STAT_W: 22, PTS_W: 44, SCALE: 3, K: 0.95, TROPHY_MAX_H: 110, TROPHY_MAX_W: 160 }
    : { W: 380, HEAD: 30, ROW: 30, CAPTION: 18, GAP_X: 70, GAP_Y: 26, MARGIN: 40, TITLE_H: 90, RANK_W: 30, STAT_W: 26, PTS_W: 52, SCALE: 2, K: 1, TROPHY_MAX_H: 170, TROPHY_MAX_W: 220 })
  STATS_TOTAL = STAT_W * 4 + PTS_W
}

const NAVY = '#141c3a'
const GOLD = '#c8981a'
const LINE = '#64748b'

interface Placed { node: RoadmapNode; x: number; y: number; h: number; children: Placed[]; eff?: number }

const boxHeight = (node: RoadmapNode) => HEAD + Math.max(1, node.rows.length) * ROW

/** Profondeur maximale d'un sous-arbre (la racine du sous-arbre = 1). */
const heightOf = (node: RoadmapNode): number => 1 + Math.max(0, ...node.children.map(heightOf))

export interface RoadmapDrawInput {
  title: string
  subtitle: string
  root: RoadmapNode
  winnerName: string
  trophy: HTMLImageElement | null
  mode?: DrawMode
}

/** Place les boîtes ; retourne la taille du canvas. */
function layout(input: RoadmapDrawInput) {
  const { root } = input
  const trophy = input.trophy
  const trophyH = trophy ? Math.min(TROPHY_MAX_H, TROPHY_MAX_W * trophy.height / trophy.width, trophy.height) : 0

  const place = (node: RoadmapNode, depth: number, maxDepth: number, side: 'L' | 'R', cursor: { y: number }, rootX: number): Placed => {
    const h = boxHeight(node)
    const isLeaf = node.children.length === 0
    const effective = isLeaf ? maxDepth : depth // les pools de départ vont tout à l'extérieur
    const x = side === 'L' ? rootX - effective * (W + GAP_X) : rootX + effective * (W + GAP_X)
    if (isLeaf) {
      const top = cursor.y + CAPTION
      cursor.y = top + h + GAP_Y
      return { node, x, y: top, h, children: [] }
    }
    const kids = node.children.map((c) => place(c, depth + 1, maxDepth, side, cursor, rootX))
    const centers = kids.map((k) => k.y + k.h / 2)
    const center = (Math.min(...centers) + Math.max(...centers)) / 2
    return { node, x, y: center - h / 2, h, children: kids }
  }

  const leftNodes = root.children.filter((_, i) => i % 2 === 0)
  const rightNodes = root.children.filter((_, i) => i % 2 === 1)
  const depthL = Math.max(0, ...leftNodes.map(heightOf))
  const depthR = Math.max(0, ...rightNodes.map(heightOf))
  const rootX = MARGIN + depthL * (W + GAP_X)
  const width = rootX + W + depthR * (W + GAP_X) + MARGIN

  const cursorL = { y: 0 }
  const cursorR = { y: 0 }
  const left = leftNodes.map((n) => place(n, 1, depthL, 'L', cursorL, rootX))
  const right = rightNodes.map((n) => place(n, 1, depthR, 'R', cursorR, rootX))
  const stackL = Math.max(0, cursorL.y - GAP_Y)
  const stackR = Math.max(0, cursorR.y - GAP_Y)
  const stack = Math.max(stackL, stackR, boxHeight(root) + CAPTION)

  // Centre les deux côtés l'un par rapport à l'autre
  const shift = (list: Placed[], dy: number) => list.forEach((p) => { p.y += dy; shift(p.children, dy) })
  shift(left, (stack - stackL) / 2)
  shift(right, (stack - stackR) / 2)

  const rootH = boxHeight(root)
  let rootY = stack / 2 - rootH / 2 + CAPTION / 2
  // Place pour le trophée au-dessus de la racine
  const above = CAPTION + (trophy ? trophyH + 16 : 0)
  const topLimit = rootY - above
  const dy = TITLE_H + Math.max(0, -topLimit)
  shift(left, dy); shift(right, dy)
  rootY += dy
  const rootPlaced: Placed = { node: root, x: rootX, y: rootY, h: rootH, children: [] }
  const bottom = Math.max(rootY + rootH + (input.winnerName ? 60 : 0), ...[...left, ...right].flatMap(function all(p: Placed): number[] { return [p.y + p.h, ...p.children.flatMap(all)] }))
  return { left, right, rootPlaced, width, height: bottom + MARGIN, trophyH, rootX }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Texte tronqué avec « … » pour tenir dans `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text
  const font = ctx.font
  const size = font.match(/(\d+(?:\.\d+)?)px/)
  if (size) for (let k = 0.92; k >= 0.8; k -= 0.04) {
    ctx.font = font.replace(size[0], `${+size[1] * k}px`)
    if (ctx.measureText(text).width <= max) return text
  }
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1)
  return t + '…'
}

function drawBox(ctx: CanvasRenderingContext2D, p: Placed) {
  const { node, x, y, h } = p
  ctx.textBaseline = 'middle'

  // légende au-dessus
  ctx.font = `600 ${11*K}px ${FONT}`
  ctx.fillStyle = '#475569'
  ctx.textAlign = 'left'
  ctx.fillText(node.caption.toUpperCase(), x, y - CAPTION / 2 - 1)

  ctx.save()
  roundRect(ctx, x, y, W, h, 6)
  ctx.clip()

  // en-tête
  const gradient = ctx.createLinearGradient(x, 0, x + W, 0)
  gradient.addColorStop(0, '#785808'); gradient.addColorStop(1, '#503400')
  ctx.fillStyle = gradient
  ctx.fillRect(x, y, W, HEAD)
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${12*K}px ${FONT}`
  ctx.textAlign = 'left'
  const statsLeft = x + W - STATS_TOTAL
  ctx.fillText(fit(ctx, node.title.toUpperCase(), (node.showStats ? statsLeft - x : W) - 20), x + 12, y + HEAD / 2)
  if (node.showStats) {
    ctx.textAlign = 'center'
    ctx.font = `600 ${11*K}px ${FONT}`
    ctx.fillStyle = 'rgba(255,255,255,.8)'
    ;['J', 'V', 'N', 'D'].forEach((label, i) => ctx.fillText(label, statsLeft + STAT_W * i + STAT_W / 2, y + HEAD / 2))
    ctx.fillStyle = '#67e8f9'
    ctx.font = `700 ${11*K}px ${FONT}`
    ctx.fillText('PTS', statsLeft + STAT_W * 4 + PTS_W / 2, y + HEAD / 2)
  }

  // lignes
  const rows = node.rows.length ? node.rows : [{ name: '—', placeholder: true, qualified: false } as RoadmapNode['rows'][number]]
  rows.forEach((row, i) => {
    const top = y + HEAD + i * ROW
    ctx.fillStyle = '#845407'
    ctx.fillRect(x, top, W, ROW)
    ctx.fillStyle = 'rgba(255,255,255,.12)'
    ctx.fillRect(x, top, W, 1)
    // pastille du rang : bleue pour le premier (dès qu'un match est joué), orange pour les autres
    ctx.fillStyle = row.placeholder || !node.started ? 'rgba(100,116,139,.55)' : i === 0 ? 'rgba(34,211,238,.3)' : 'rgba(249,115,22,.55)'
    ctx.fillRect(x, top, RANK_W, ROW)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.font = `700 ${12*K}px ${FONT}`
    ctx.fillText(String(i + 1), x + RANK_W / 2, top + ROW / 2)

    // nom
    const nameMax = (node.showStats ? statsLeft : x + W) - (x + RANK_W + 10) - 8
    ctx.textAlign = 'left'
    ctx.fillStyle = row.placeholder ? 'rgba(255,255,255,.7)' : '#fff'
    ctx.font = row.placeholder ? `italic 500 ${13*K}px ${FONT}` : `700 ${13*K}px ${FONT}`
    const shown = fit(ctx, row.placeholder ? row.name : row.name.toUpperCase(), nameMax)
    ctx.fillText(shown, x + RANK_W + 10, top + ROW / 2)
    let after = x + RANK_W + 10 + ctx.measureText(shown).width
    if (row.sub && !row.placeholder && !COMPACT) {
      ctx.font = `400 ${11*K}px ${FONT}`
      ctx.fillStyle = 'rgba(255,255,255,.7)'
      const sub = fit(ctx, row.sub, Math.max(0, (node.showStats ? statsLeft : x + W) - after - 14))
      if (sub !== '…') { ctx.fillText(sub, after + 5, top + ROW / 2); after += 5 + ctx.measureText(sub).width }
    }
    if (row.qualified) {
      ctx.font = `700 ${11*K}px ${FONT}`
      ctx.fillStyle = '#67e8f9'
      ctx.fillText('▲', Math.min(after + 6, (node.showStats ? statsLeft : x + W) - 14), top + ROW / 2)
    }

    // statistiques
    if (node.showStats && row.stats) {
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(255,255,255,.9)'
      ctx.font = `400 ${12*K}px ${FONT}`
      ;[row.stats.played, row.stats.wins, row.stats.draws, row.stats.losses].forEach((n, k) => ctx.fillText(String(n), statsLeft + STAT_W * k + STAT_W / 2, top + ROW / 2))
      ctx.fillStyle = '#fff'
      ctx.font = `700 ${12*K}px ${FONT}`
      ctx.fillText(row.stats.points.toFixed(2), statsLeft + STAT_W * 4 + PTS_W / 2, top + ROW / 2)
    }
  })
  ctx.restore()
}

/** Traits entre une étape et les étapes qui l'alimentent. */
function drawLinks(ctx: CanvasRenderingContext2D, parent: Placed, kids: Placed[], side: 'L' | 'R') {
  if (!kids.length) return
  const parentEdge = side === 'L' ? parent.x : parent.x + W
  const mid = side === 'L' ? parentEdge - GAP_X / 2 : parentEdge + GAP_X / 2
  const py = parent.y + parent.h / 2
  const ys = kids.map((k) => k.y + k.h / 2)
  ctx.beginPath()
  kids.forEach((k, i) => { ctx.moveTo(side === 'L' ? k.x + W : k.x, ys[i]); ctx.lineTo(mid, ys[i]) })
  ctx.moveTo(mid, Math.min(py, ...ys)); ctx.lineTo(mid, Math.max(py, ...ys))
  ctx.moveTo(mid, py); ctx.lineTo(parentEdge, py)
  ctx.stroke()
}


/* ---------- Disposition verticale (impression) : racine au milieu, côté 1 en haut, côté 2 en bas ---------- */

function layoutVertical(input: RoadmapDrawInput) {
  const { root, trophy } = input
  const LEVEL = CAPTION + GAP_Y
  const rootH = boxHeight(root)
  const top = root.children.filter((_, i) => i % 2 === 0)
  const bottom = root.children.filter((_, i) => i % 2 === 1)
  const trophyH = trophy ? Math.min(TROPHY_MAX_H, rootH + 20, TROPHY_MAX_W * trophy.height / trophy.width) : 0

  const placeX = (node: RoadmapNode, depth: number, maxDepth: number, cur: { x: number }): Placed => {
    const h = boxHeight(node)
    if (!node.children.length) { const p: Placed = { node, x: cur.x, y: 0, h, children: [], eff: maxDepth }; cur.x += W + GAP_X; return p }
    const kids = node.children.map((c) => placeX(c, depth + 1, maxDepth, cur))
    const centers = kids.map((k) => k.x + W / 2)
    return { node, x: (Math.min(...centers) + Math.max(...centers)) / 2 - W / 2, y: 0, h, children: kids, eff: depth }
  }
  const curT = { x: 0 }, curB = { x: 0 }
  const dT = Math.max(0, ...top.map(heightOf)), dB = Math.max(0, ...bottom.map(heightOf))
  const T = top.map((n) => placeX(n, 1, dT, curT))
  const B = bottom.map((n) => placeX(n, 1, dB, curB))

  // Hauteur de chaque niveau, puis position verticale (racine : y = 0)
  const walk = (list: Placed[], fn: (p: Placed) => void) => list.forEach((p) => { fn(p); walk(p.children, fn) })
  const levels = (list: Placed[], n: number) => { const hs = Array(n + 1).fill(0); walk(list, (p) => { hs[p.eff!] = Math.max(hs[p.eff!], p.h) }); return hs }
  const hT = levels(T, dT), hB = levels(B, dB)
  walk(T, (p) => { let edge = -LEVEL; for (let k = 1; k < p.eff!; k++) edge -= hT[k] + LEVEL; p.y = edge - p.h })
  walk(B, (p) => { let edge = rootH + LEVEL; for (let k = 1; k < p.eff!; k++) edge += hB[k] + LEVEL; p.y = edge })

  const stackT = Math.max(0, curT.x - GAP_X), stackB = Math.max(0, curB.x - GAP_X)
  const side = TROPHY_MAX_W + 40
  const width = Math.max(Math.max(stackT, stackB) + 2 * MARGIN, W + 2 * side + 2 * MARGIN)
  const shiftX = (list: Placed[], stack: number) => walk(list, (p) => { p.x += (width - stack) / 2 })
  shiftX(T, stackT); shiftX(B, stackB)
  const all: Placed[] = []; walk([...T, ...B], (p) => all.push(p))
  const minY = Math.min(0, ...all.map((p) => p.y))
  const dy = TITLE_H + CAPTION - minY
  all.forEach((p) => { p.y += dy })
  const rootPlaced: Placed = { node: root, x: width / 2 - W / 2, y: dy, h: rootH, children: [] }
  const height = Math.max(dy + rootH, ...all.map((p) => p.y + p.h)) + MARGIN
  return { T, B, rootPlaced, width, height, trophyH }
}

function drawLinksV(ctx: CanvasRenderingContext2D, parent: Placed, kids: Placed[], side: 'T' | 'B') {
  if (!kids.length) return
  const edge = side === 'T' ? parent.y : parent.y + parent.h
  const mid = side === 'T' ? edge - (CAPTION + GAP_Y) / 2 : edge + (CAPTION + GAP_Y) / 2
  const px = parent.x + W / 2
  const xs = kids.map((k) => k.x + W / 2)
  ctx.beginPath()
  kids.forEach((k, i) => { ctx.moveTo(xs[i], side === 'T' ? k.y + k.h : k.y); ctx.lineTo(xs[i], mid) })
  ctx.moveTo(Math.min(px, ...xs), mid); ctx.lineTo(Math.max(px, ...xs), mid)
  ctx.moveTo(px, mid); ctx.lineTo(px, edge)
  ctx.stroke()
}

function drawVertical(canvas: HTMLCanvasElement, input: RoadmapDrawInput) {
  const { T, B, rootPlaced, width, height, trophyH } = layoutVertical(input)
  canvas.width = Math.round(width * SCALE)
  canvas.height = Math.round(height * SCALE)
  const ctx = canvas.getContext('2d')!
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = NAVY
  ctx.font = `700 ${26 * K}px ${FONT}`
  ctx.fillText(input.title, width / 2, 28)
  ctx.font = `500 ${13 * K}px ${FONT}`
  ctx.fillStyle = '#64748b'
  ctx.fillText(input.subtitle, width / 2, 52)
  ctx.fillStyle = GOLD
  ctx.fillRect(width / 2 - 50, 62, 100, 3)

  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'
  const links = (p: Placed, side: 'T' | 'B') => { drawLinksV(ctx, p, p.children, side); p.children.forEach((c) => links(c, side)) }
  drawLinksV(ctx, rootPlaced, T, 'T'); T.forEach((p) => links(p, 'T'))
  drawLinksV(ctx, rootPlaced, B, 'B'); B.forEach((p) => links(p, 'B'))
  const boxes = (p: Placed) => { drawBox(ctx, p); p.children.forEach(boxes) }
  T.forEach(boxes); B.forEach(boxes); boxes(rootPlaced)

  const cy = rootPlaced.y + rootPlaced.h / 2
  if (input.trophy) {
    const drawW = trophyH * input.trophy.width / input.trophy.height
    ctx.drawImage(input.trophy, rootPlaced.x - 20 - drawW, cy - trophyH / 2, drawW, trophyH)
  }
  if (input.winnerName) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
    ctx.fillStyle = GOLD
    ctx.font = `700 ${15 * K}px ${FONT}`
    ctx.fillText(fit(ctx, `Vainqueur : ${input.winnerName}`, TROPHY_MAX_W + 20), rootPlaced.x + W + 20, cy)
  }
}

/** Dessine le roadmap et redimensionne le canvas. */
export function drawRoadmap(canvas: HTMLCanvasElement, input: RoadmapDrawInput) {
  useStyle(input.mode || 'screen')
  if (COMPACT) return drawVertical(canvas, input)
  const { left, right, rootPlaced, width, height, trophyH, rootX } = layout(input)
  canvas.width = Math.round(width * SCALE)
  canvas.height = Math.round(height * SCALE)
  const ctx = canvas.getContext('2d')!
  ctx.scale(SCALE, SCALE)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  // titre
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = NAVY
  ctx.font = `700 ${30*K}px ${FONT}`
  ctx.fillText(input.title, width / 2, 36)
  ctx.font = `500 ${14*K}px ${FONT}`
  ctx.fillStyle = '#64748b'
  ctx.fillText(input.subtitle, width / 2, 64)
  ctx.fillStyle = GOLD
  ctx.fillRect(width / 2 - 60, 78, 120, 3)

  // traits
  ctx.strokeStyle = LINE
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  const links = (p: Placed, side: 'L' | 'R') => { drawLinks(ctx, p, p.children, side); p.children.forEach((c) => links(c, side)) }
  drawLinks(ctx, rootPlaced, left, 'L'); left.forEach((p) => links(p, 'L'))
  drawLinks(ctx, rootPlaced, right, 'R'); right.forEach((p) => links(p, 'R'))

  // boîtes
  const boxes = (p: Placed) => { drawBox(ctx, p); p.children.forEach(boxes) }
  left.forEach(boxes); right.forEach(boxes); boxes(rootPlaced)

  // trophée et vainqueur
  const cx = rootX + W / 2
  if (input.trophy) {
    const drawH = trophyH
    const drawW = drawH * input.trophy.width / input.trophy.height
    ctx.drawImage(input.trophy, cx - drawW / 2, rootPlaced.y - CAPTION - 12 - drawH, drawW, drawH)
  }
  if (input.winnerName) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillStyle = GOLD
    ctx.font = `700 ${18*K}px ${FONT}`
    ctx.fillText(`Vainqueur : ${input.winnerName}`, cx, rootPlaced.y + rootPlaced.h + 30)
  }
}
