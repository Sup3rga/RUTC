import { useEffect, useState } from 'react'

/** Force un rafraîchissement régulier (minuteurs). */
export function useTick(ms = 300) {
  const [, set] = useState(0)
  useEffect(() => {
    const id = setInterval(() => set((x) => x + 1), ms)
    return () => clearInterval(id)
  }, [ms])
}
