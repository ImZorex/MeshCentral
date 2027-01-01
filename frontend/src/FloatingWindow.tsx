import { useRef, useState, useEffect } from 'preact/hooks'

// Floating tool windows: draggable by the title bar, resizable from the corner,
// click-to-raise z-order, cascading spawn positions. Multiple instances allowed
// (same tool on several devices, or different tools side by side).
let zTop = 40
let spawnIdx = 0
// T-j3b: page-level minimize dock. Windows animate to a bottom-right chip
// (title + restore); stack = bottom row, newest at the LEFT end. Mounted registry so
// every window re-renders its slot when any window minimizes/restores.
let uid = 0
const dock: { id: number; t: number }[] = []
const subs = new Set<() => void>()
const bump = () => subs.forEach(f => f())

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
  // T-x: launch centered (computes the cascade slot once; drag/resize unaffected)
  center?: boolean
  // T-xb: modal splash mode — centered, title-bar-free, undraggable, overlay-blocking
  modal?: boolean
  children?: any
}) {
  const el = useRef<HTMLDivElement | null>(null)
  // T-j3/j3b: uniform minimize — animates to a floating bottom-right chip; body stays
  // MOUNTED (display:none) so terminal/desktop/file WS streams survive minimize.
  const idRef = useRef(++uid)
  const [min, setMin] = useState(false)
  const [anim, setAnim] = useState(false)
  const [, setTick] = useState(0)
  useEffect(() => { const f = () => setTick(x => x + 1); subs.add(f); return () => { subs.delete(f); const i = dock.findIndex(d => d.id === idRef.current); if (i >= 0) { dock.splice(i, 1); bump() } } }, [])
  function toggleMin() {
    setAnim(true)
    if (!min) { dock.push({ id: idRef.current, t: Date.now() }); raise() }
    else { const i = dock.findIndex(d => d.id === idRef.current); if (i >= 0) dock.splice(i, 1) }
    bump(); setMin(!min)
    setTimeout(() => setAnim(false), 260)
  }
  const rank = min ? Math.max(0, dock.length - 1 - dock.findIndex(d => d.id === idRef.current)) : 0
  const pos = useRef<number | null>(null)
  if (pos.current === null) pos.current = spawnIdx++ % 7
  const P = pos.current

  function raise() {
    if (el.current) el.current.style.zIndex = String(++zTop)
  }
  function dragStart(e: any) {
    if (min) return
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
  // T-xb: modal mode — centered, no title bar, no drag handlers at all, app-dimming
  // click-blocking overlay beneath. Only chrome is a floating X in the body corner.
  if (props.modal) return (
    <>
      <div class="fixed inset-0" style={{ background: 'rgba(0,0,0,.45)', zIndex: zTop }} />
      <div ref={el} class="fixed rounded-card border border-line bg-surface shadow-2xl flex flex-col overflow-hidden"
        style={{ top: `calc((100vh - ${props.height ?? '70vh'}) / 2)`, left: `calc((100vw - ${props.width ?? '60vw'}) / 2)`,
          width: props.width ?? '60vw', height: props.height ?? '70vh', maxWidth: '94vw', maxHeight: '90vh', zIndex: 9999 }}>
        <button class="absolute top-3 right-3 p-1.5 rounded-md hover:bg-hover text-ink-dim z-10" title="Close" onClick={props.onClose}><XIcon /></button>
        <div class="flex-1 min-h-0 overflow-auto p-[var(--pad-card)]">{props.children}</div>
      </div>
    </>
  )
  return (
    <div ref={el} class="fixed rounded-card border border-line bg-surface shadow-2xl flex flex-col overflow-hidden"
      {...(props.noMenu ? { onContextMenu: (e: any) => e.preventDefault() } : {})}
      onMouseDown={raise}
      style={min
        ? { top: `${window.innerHeight - 48 - rank * 44}px`, left: `${window.innerWidth - 268}px`,
            width: '256px', height: '36px', resize: 'none', zIndex: zTop,
            transition: anim ? 'top .25s ease, left .25s ease, width .25s ease, height .25s ease' : 'none' }
        : { top: props.center ? `calc((100vh - ${props.height ?? '70vh'}) / 2)` : `calc(7vh + ${P * 3.2}vh)`, left: props.center ? `calc((100vw - ${props.width ?? '60vw'}) / 2)` : `calc(6vw + ${P * 3.2}vw)`,
            width: props.width ?? '60vw', height: props.height ?? '70vh',
            resize: 'both', minWidth: '420px', minHeight: '220px', maxWidth: '96vw', maxHeight: '92vh', zIndex: zTop,
            transition: anim ? 'top .25s ease, left .25s ease, width .25s ease, height .25s ease' : 'none' }}>
      <div class={`px-3 flex items-center gap-2 bg-raised text-[13px] shrink-0 select-none ${min ? 'h-9' : 'h-10 border-b border-line'}`} style={{ cursor: min ? 'pointer' : 'move' }}
        onMouseDown={dragStart} onDblClick={min ? toggleMin : undefined}>
        {Icon ? <Icon size={14} class="text-accent-hi" /> : null}
        <span class="font-medium truncate flex-1 min-w-0">{props.devName} - {titleCase(props.tool)}</span>
        <span class="ml-auto flex items-center gap-2">{!min && props.header}
          <button class="p-1 rounded hover:bg-hover" title={min ? 'Restore' : 'Minimize'} onClick={toggleMin}>{min ? <RSquareIcon /> : <MIcon />}</button>
          {!min && <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><XIcon /></button>}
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
