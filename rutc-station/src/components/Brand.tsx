/** Anneau or / sable du menu du Manager + nom de l'application. */
export default function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="size-[22px] shrink-0 rounded-full border-4 border-sand shadow-[inset_0_0_0_3px_#c8981a]" />
      <div className="leading-tight">
        <div className="text-lg font-semibold">RUTC Station</div>
        <div className="text-xs text-slate-400">Poste participant</div>
      </div>
    </div>
  )
}
