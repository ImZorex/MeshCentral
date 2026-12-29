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

export function SortHeader<T>(props: { u: ReturnType<typeof useSort<T>>, col: string, label: string, cls?: string, width?: number, onWidth?: (px: number) => void }) {
  const { u, col, label } = props
  const active = u.state.key === col
  const Icon = !active ? ChevronsUpDown : u.state.dir === 1 ? ArrowUp : ArrowDown
  function startDrag (e: any) {
    e.preventDefault(); e.stopPropagation()
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement
    const x0 = e.clientX, w0 = props.width ?? th.getBoundingClientRect().width
    const mv = (ev: MouseEvent) => props.onWidth && props.onWidth(Math.max(48, w0 + ev.clientX - x0))
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up) }
    addEventListener('mousemove', mv); addEventListener('mouseup', up)
  }
  return (
    <th class={`relative px-3 font-medium select-none cursor-pointer hover:text-ink h-[var(--row-h)] ${props.cls ?? ''}`} onClick={() => u.toggle(col)}
      style={props.width != null ? { width: props.width + 'px' } : undefined}>
      <span class="inline-flex items-center gap-1">{label}<Icon size={12} class={active ? 'text-accent-hi' : 'opacity-40'} /></span>
      {props.onWidth && <span onMouseDown={startDrag} onClick={(e: any) => e.stopPropagation()} class="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-accent/40" />}
    </th>
  )
}
