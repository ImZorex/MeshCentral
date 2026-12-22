import { useEffect, useState } from 'preact/hooks'

// Minimal hash router: '#/devices' -> '/devices'
export function useHashRoute(fallback = '/dashboard') {
  const read = () => (location.hash.slice(1) || fallback)
  const [path, setPath] = useState(read())
  useEffect(() => {
    const f = () => setPath(read())
    window.addEventListener('hashchange', f)
    if (!location.hash) location.hash = fallback
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return path
}

export const navigate = (p: string) => { location.hash = p }
