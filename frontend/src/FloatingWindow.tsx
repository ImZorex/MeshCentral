import { useRef, useState } from 'preact/hooks'

// Floating tool windows: draggable by the title bar, resizable from the corner,
// click-to-raise z-order, cascading spawn positions. Multiple instances allowed
// (same tool on several devices, or different tools side by side).
let zTop = 40
let spawnIdx = 0

export function FloatingWindow(props: {
  // T-j2 convention (single source of truth): devName = device/subject label,
  // tool = feature name; title is composed ONLY here as 'devName - TitleCase(tool)'.
  // Never build window titles inside panes.
  devName: string
  tool: string
  icon?: any
  onClose: () => void
  header?: any
  width?: string
  height?: string
  noMenu?: boolean
  children?: any
}) {
  const el = useRef<HTMLDivElement | null>(null)
  // T-j3: uniform minimize for every popup (collapse to title bar; body stays MOUNTED so
  // terminal/desktop/file streams survive minimize). One control here = all nine windows.
  const [min, setMin] = useState(false)
  const pos = useRef<number | null>(null)
  if (pos.current === null) pos.current = spawnIdx++ % 7
  const P = pos.current

  function raise() {
    if (el.current) el.current.style.zIndex = String(++zTop)
  }
  function dragStart(e: any) {
    if ((e.target as HTMLElement).closest('button,select,input')) return
    const w = el.current
    if (!w) return
    raise()
    const startX = e.clientX, startY = e.clientY
    const rect = w.getBoundingClientRect()
    w.style.left = rect.left + 'px'; w.style.top = rect.top + 'px'; w.style.right = 'auto'; w.style.bottom = 'auto'
    const move = (ev: MouseEvent) => { w.style.left = Math.max(-rect.width + 80, Math.min(window.innerWidth - 40, rect.left + ev.clientX - startX)) + 'px'
      w.style.top = Math.max(0, Math.min(window.innerHeight - 36, rect.top + ev.clientY - startY)) + 'px' }
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    e.preventDefault()
  }

  const Icon = props.icon
  // T-e: Title Case the window-title half and present all popups as '<device name> - <Window Title>'
  const titleCase = (s: string) => s.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  return (
    <div ref={el} class="fixed rounded-card border border-line bg-surface shadow-2xl flex flex-col overflow-hidden"
      {...(props.noMenu ? { onContextMenu: (e: any) => e.preventDefault() } : {})}
      onMouseDown={raise}
      style={{ top: `calc(7vh + ${P * 3.2}vh)`, left: `calc(6vw + ${P * 3.2}vw)`,
        width: props.width ?? '60vw', height: min ? 'auto' : (props.height ?? '70vh'),
        resize: 'both', minWidth: '420px', minHeight: '220px', maxWidth: '96vw', maxHeight: '92vh', zIndex: zTop }}>
      <div class="h-10 px-3 flex items-center gap-2 border-b border-line bg-raised text-[13px] shrink-0 select-none" style={{ cursor: 'move' }}
        onMouseDown={dragStart}>
        {Icon ? <Icon size={14} class="text-accent-hi" /> : null}
        <span class="font-medium">{props.devName} - {titleCase(props.tool)}</span>
        <span class="ml-auto flex items-center gap-2">{props.header}
          <button class="p-1 rounded hover:bg-hover" title={min ? 'Restore' : 'Minimize'} onClick={() => setMin(!min)}>{min ? <RSquareIcon /> : <MIcon />}</button>
          <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><XIcon /></button>
        </span>
      </div>
      <div class="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ display: min ? 'none' : 'flex' }}>
        {props.children}
      </div>
    </div>
  )
}

function MIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14" /></svg>
  )
}
function RSquareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
  )
}
function XIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
  )
}
