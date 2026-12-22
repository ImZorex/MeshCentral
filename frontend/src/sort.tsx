import { useMemo, useState } from 'preact/hooks'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-preact'

export interface SortState { key: string; dir: 1 | -1 }

export function useSort<T>(rows: T[], accessors: Record<string, (r: T) => string | number>, initial = 'name') {
  const [st, setSt] = useState<SortState>({ key: initial, dir: 1 })
  const toggle = (key: string) => setSt(s => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }))
  const sorted = useMemo(() => {
    const get = accessors[st.key]
    if (!get) return rows
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b)
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * st.dir
      return String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true }) * st.dir
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, st.key, st.dir])
  return { sorted, toggle, state: st }
}

export function SortHeader<T>(props: { u: ReturnType<typeof useSort<T>>, col: string, label: string, cls?: string }) {
  const { u, col, label } = props
  const active = u.state.key === col
  const Icon = !active ? ChevronsUpDown : u.state.dir === 1 ? ArrowUp : ArrowDown
  return (
    <th class={`px-3 font-medium select-none cursor-pointer hover:text-ink h-[var(--row-h)] ${props.cls ?? ''}`} onClick={() => u.toggle(col)}>
      <span class="inline-flex items-center gap-1">{label}<Icon size={12} class={active ? 'text-accent-hi' : 'opacity-40'} /></span>
    </th>
  )
}
