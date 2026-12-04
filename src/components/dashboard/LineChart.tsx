/** Courbe SVG : un point par jour. */
export default function LineChart({ points }: { points: [string, number][] }) {
  const W = 560, H = 230, left = 36, bottom = 30, top = 12, right = 14
  const max = Math.max(4, Math.ceil(Math.max(...points.map((p) => p[1]), 1) / 4) * 4)
  const x = (i: number) => left + (points.length < 2 ? (W - left - right) / 2 : (i * (W - left - right)) / (points.length - 1))
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[1])}`).join(' ')

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Matchs terminés par jour">
      {[0, 1, 2, 3, 4].map((i) => {
        const v = (max * i) / 4
        return (
          <g key={i}>
            <line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke="#e9ebf3" />
            <text x={left - 8} y={y(v) + 4} textAnchor="end" className="fill-default-500 text-xs">{v}</text>
          </g>
        )
      })}
      {points.length > 1 && <path d={`${path} L${x(points.length - 1)} ${y(0)} L${x(0)} ${y(0)}Z`} fill="#4f57c914" />}
      <path d={path} fill="none" stroke="#4f57c9" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p[0]}>
          <circle cx={x(i)} cy={y(p[1])} r="5" fill="#fff" stroke="#4f57c9" strokeWidth="2.5"><title>{p[0]} : {p[1]}</title></circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-default-500 text-xs">{p[0].slice(5)}</text>
        </g>
      ))}
    </svg>
  )
}
