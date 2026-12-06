// Dessin du roadmap d'une catégorie sur un canvas (écran, impression, export PNG).
// Disposition : l'étape finale au centre, les sous-arbres alternent à gauche / à droite,
// les pools de départ (feuilles) sont alignés sur le bord extérieur.
import type { RoadmapNode } from './tree'

const FONT = "'Geist Variable', system-ui, -apple-system, 'Segoe UI', sans-serif"
const W = 380 // largeur d'une boîte
const HEAD = 30
const ROW = 30
const CAPTION = 18
const GAP_X = 70
const GAP_Y = 26
const MARGIN = 40
const TITLE_H = 90
const RANK_W = 30
const STAT_W = 26
const PTS_W = 52
const STATS_TOTAL = STAT_W * 4 + PTS_W
const SCALE = 2 // netteté (impression / PNG)
const TROPHY_MAX_H = 170
const TROPHY_MAX_W = 220

const NAVY = '#141c3a'
const GOLD = '#c8981a'
const LINE = '#64748b'

interface Placed { node: RoadmapNode; x: number; y: number; h: number; children: Placed[] }

const boxHeight = (node: RoadmapNode) => HEAD + Math.max(1, node.rows.length) * ROW

/** Profondeur maximale d'un sous-arbre (la racine du sous-arbre = 1). */
const heightOf = (node: RoadmapNode): number => 1 + Math.max(0, ...node.children.map(heightOf))

export interface RoadmapDrawInput {
  title: string
  subtitle: string
  root: RoadmapNode
  winnerName: string
  trophy: HTMLImageElement | null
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
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1)
  return t + '…'
}

function drawBox(ctx: CanvasRenderingContext2D, p: Placed) {
  const { node, x, y, h } = p
  ctx.textBaseline = 'middle'

  // légende au-dessus
  ctx.font = `600 11px ${FONT}`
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
  ctx.font = `700 12px ${FONT}`
  ctx.textAlign = 'left'
  const statsLeft = x + W - STATS_TOTAL
  ctx.fillText(fit(ctx, node.title.toUpperCase(), (node.showStats ? statsLeft - x : W) - 20), x + 12, y + HEAD / 2)
  if (node.showStats) {
    ctx.textAlign = 'center'
    ctx.font = `600 11px ${FONT}`
    ctx.fillStyle = 'rgba(255,255,255,.8)'
    ;['J', 'V', 'N', 'D'].forEach((label, i) => ctx.fillText(label, statsLeft + STAT_W * i + STAT_W / 2, y + HEAD / 2))
    ctx.fillStyle = '#67e8f9'
    ctx.font = `700 11px ${FONT}`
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
    ctx.font = `700 12px ${FONT}`
    ctx.fillText(String(i + 1), x + RANK_W / 2, top + ROW / 2)

    // nom
    const nameMax = (node.showStats ? statsLeft : x + W) - (x + RANK_W + 10) - 8
    ctx.textAlign = 'left'
    ctx.fillStyle = row.placeholder ? 'rgba(255,255,255,.7)' : '#fff'
    ctx.font = row.placeholder ? `italic 500 13px ${FONT}` : `700 13px ${FONT}`
    const shown = fit(ctx, row.placeholder ? row.name : row.name.toUpperCase(), nameMax)
    ctx.fillText(shown, x + RANK_W + 10, top + ROW / 2)
    let after = x + RANK_W + 10 + ctx.measureText(shown).width
    if (row.sub && !row.placeholder) {
      ctx.font = `400 11px ${FONT}`
      ctx.fillStyle = 'rgba(255,255,255,.7)'
      const sub = fit(ctx, row.sub, Math.max(0, (node.showStats ? statsLeft : x + W) - after - 14))
      if (sub !== '…') { ctx.fillText(sub, after + 5, top + ROW / 2); after += 5 + ctx.measureText(sub).width }
    }
    if (row.qualified) {
      ctx.font = `700 11px ${FONT}`
      ctx.fillStyle = '#67e8f9'
      ctx.fillText('▲', Math.min(after + 6, (node.showStats ? statsLeft : x + W) - 14), top + ROW / 2)
    }

    // statistiques
    if (node.showStats && row.stats) {
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(255,255,255,.9)'
      ctx.font = `400 12px ${FONT}`
      ;[row.stats.played, row.stats.wins, row.stats.draws, row.stats.losses].forEach((n, k) => ctx.fillText(String(n), statsLeft + STAT_W * k + STAT_W / 2, top + ROW / 2))
      ctx.fillStyle = '#fff'
      ctx.font = `700 12px ${FONT}`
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

/** Dessine le roadmap et redimensionne le canvas. */
export function drawRoadmap(canvas: HTMLCanvasElement, input: RoadmapDrawInput) {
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
  ctx.font = `700 30px ${FONT}`
  ctx.fillText(input.title, width / 2, 36)
  ctx.font = `500 14px ${FONT}`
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
    ctx.font = `700 18px ${FONT}`
    ctx.fillText(`Vainqueur : ${input.winnerName}`, cx, rootPlaced.y + rootPlaced.h + 30)
  }
}
