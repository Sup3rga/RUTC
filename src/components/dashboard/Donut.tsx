export type Segment = { name: string; value: number; color: string }

/** Anneau SVG : répartition des matchs. */
export default function Donut({ segments, total }: { segments: Segment[]; total: number }) {
  const r = 70
  const C = 2 * Math.PI * r
  let offset = 0
  return (
    <svg viewBox="0 0 200 200" className="w-[190px] shrink-0" role="img" aria-label="Répartition des matchs">
      <circle cx="100" cy="100" r={r} fill="none" stroke="#eef0f6" strokeWidth="26" />
      {total > 0 &&
        segments.map((s) => {
          const len = (s.value / total) * C
          const el = (
            <circle key={s.name} cx="100" cy="100" r={r} fill="none" stroke={s.color} strokeWidth="26"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 100 100)" />
          )
          offset += len
          return el
        })}
      <text x="100" y="102" textAnchor="middle" className="fill-foreground text-3xl font-semibold">{total}</text>
      <text x="100" y="124" textAnchor="middle" className="fill-default-500 text-[13px]">matchs</text>
    </svg>
  )
}
