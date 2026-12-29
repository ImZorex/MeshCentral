import { useEffect, useRef, useState } from 'preact/hooks'
import { Command } from 'lucide-preact'
import { t } from './i18n'

// P3i: Ctrl/Cmd-K command palette — pages, device jumps, quick actions.
interface Item { group: string; label: string; run: () => void }

export function Palette(props: {
  pages: { path: string; labelKey: string }[]
  devices: { id: string; name: string }[]
  actions: { labelKey: string; run: () => void }[]
}) {
  const { pages, devices, actions } = props
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inpRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); setQ(''); setSel(0); setTimeout(() => inpRef.current?.focus(), 30) }
      else if (e.key === 'Escape' && open) setOpen(false)
      else if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setS(e.key === 'ArrowDown' ? 1 : -1) }
      else if (open && e.key === 'Enter' && items[sel] != null) { items[sel].run(); setOpen(false) }
    }
    let setS = (_d: number) => { }
    setS = (d) => setSel(s => { const n = (s + d + items.length) % items.length; return n })
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const needle = q.trim().toLowerCase()
  const items: Item[] = []
  for (const p of pages) if (!needle || t(p.labelKey).toLowerCase().includes(needle) || p.path.includes(needle)) items.push({ group: t('cmd.goto'), label: t(p.labelKey), run: () => { location.hash = '#' + p.path } })
  for (const d of devices) if (needle.length >= 1 && (d.name || '').toLowerCase().includes(needle)) items.push({ group: t('cmd.devices'), label: d.name || d.id.slice(-8), run: () => { try { sessionStorage.setItem('mc.focusDevice', d.id) } catch (x) { }; location.hash = '#/devices' } })
  for (const a of actions) if (!needle || a.labelKey.toLowerCase().includes(needle)) items.push({ group: t('cmd.actions'), label: t(a.labelKey), run: () => { a.run() } })

  if (!open) return null
  let lastGroup = ''
  return (
    <div class="fixed inset-0 z-50 flex items-start justify-center pt-[12vh]" style={{ background: 'rgba(0,0,0,.55)' }} onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      <div class="w-[520px] max-w-[92vw] rounded-xl border border-line bg-surface shadow-2xl overflow-hidden">
        <div class="flex items-center gap-2 px-3 border-b border-line">
          <Command size={14} class="text-accent-hi" />
          <input ref={inpRef} class="flex-1 bg-transparent py-2.5 text-[13px] outline-none" placeholder={t('cmd.placeholder')}
            value={q} onInput={(e) => { setQ((e.target as HTMLInputElement).value); setSel(0) }} />
        </div>
        <div class="max-h-[46vh] overflow-y-auto py-1">
          {items.slice(0, 40).map((it, i) => {
            const head = it.group !== lastGroup; lastGroup = it.group
            return (
              <div key={i}>
                {head && <div class="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-ink-dim">{it.group}</div>}
                <div class={'px-3 py-1.5 text-[13px] cursor-pointer ' + (i === sel ? 'bg-accent/15 text-ink-hi' : 'text-ink')}
                  onMouseEnter={() => setSel(i)} onClick={() => { it.run(); setOpen(false) }}>{it.label}</div>
              </div>)
          })}
          {items.length === 0 && <div class="p-5 text-center text-[12px] text-ink-dim">—</div>}
        </div>
      </div>
    </div>
  )
}
