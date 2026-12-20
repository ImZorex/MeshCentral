import { useMemo, useState } from 'preact/hooks'
import {
  Monitor, Laptop, Server, Smartphone, Boxes, Search, Moon, Sun,
  Rows3, Rows4, Power, Terminal, Files, ChevronRight, Activity, Shield
} from 'lucide-preact'

type DevState = 'online' | 'idle' | 'offline'
interface Device { name: string; icon: any; group: string; os: string; state: DevState; ip: string }

// Spike fixture data — replaced by control.ashx wiring in the next step.
const DEVICES: Device[] = [
  { name: 'DEV-WORKSTATION-01', icon: Monitor,  group: 'Engineering', os: 'Windows 11 Pro',    state: 'online',  ip: '192.168.0.101' },
  { name: 'LAW-LAPTOP',         icon: Laptop,   group: 'Executive',   os: 'Ubuntu 24.04',      state: 'online',  ip: '192.168.0.44'  },
  { name: 'PVE04',              icon: Server,   group: 'Infrastructure', os: 'Debian (Proxmox)', state: 'online', ip: '192.168.0.8'  },
  { name: 'NUC-GPU-40',         icon: Server,   group: 'Infrastructure', os: 'Ubuntu 24.04',   state: 'idle',    ip: '192.168.0.40'  },
  { name: 'PIXEL-9-LAW',        icon: Smartphone, group: 'Mobile',    os: 'Android 15',        state: 'online',  ip: '100.115.1.12'  },
  { name: 'OLD-TRAINER',        icon: Monitor,  group: 'Lounge',      os: 'Windows 10',        state: 'offline', ip: '192.168.0.77'  },
]

const dot: Record<DevState, string> = { online: 'bg-ok', idle: 'bg-warn', offline: 'bg-bad' }

function usePref<T extends string>(key: string, initial: T, apply: (v: T) => void) {
  const [v, setV] = useState<T>((localStorage.getItem(key) as T | null) ?? initial)
  return [v, (n: T) => { localStorage.setItem(key, n); setV(n); apply(n) }] as const
}

export function App() {
  const [theme, setTheme] = usePref<'dark' | 'light'>('mc.theme', 'dark', (t) => { document.documentElement.dataset.theme = t })
  const [density, setDensity] = usePref<'comfortable' | 'compact'>('mc.density', 'comfortable', (t) => { document.documentElement.dataset.density = t })
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<Device | null>(null)

  const rows = useMemo(() =>
    DEVICES.filter(d => !q || (d.name + d.group + d.os).toLowerCase().includes(q.toLowerCase())), [q])

  return (
    <div class="min-h-screen bg-canvas text-ink">
      <header class="h-14 border-b border-line bg-surface flex items-center gap-3 px-4 sticky top-0 z-10">
        <span class="flex items-center gap-2 font-semibold text-[15px]">
          <Boxes size={20} class="text-accent-hi" /> MeshCentral
        </span>
        <div class="flex-1 max-w-md ml-4 relative">
          <Search size={15} class="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-dim" />
          <input
            value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            placeholder="Search devices, groups, OS…  (⌘K)"
            class="w-full h-[var(--input-h)] pl-8 pr-3 rounded-md bg-raised border border-line text-[13px]
                   placeholder:text-ink-dim focus:outline-none focus:border-accent" />
        </div>
        <div class="ml-auto flex items-center gap-1.5 text-ink-dim">
          <button title="Density" onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
            class="p-1.5 rounded-md hover:bg-hover hover:text-ink transition-colors">
            {density === 'comfortable' ? <Rows4 size={16} /> : <Rows3 size={16} />}
          </button>
          <button title="Theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            class="p-1.5 rounded-md hover:bg-hover hover:text-ink transition-colors">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      <main class="p-[var(--pad-card)] grid gap-[var(--gap)] lg:grid-cols-[1fr_20rem] items-start">
        <div class="grid gap-[var(--gap)]">
          <div class="grid grid-cols-3 gap-[var(--gap)]">
            <Stat icon={Activity} label="Online" value={DEVICES.filter(d => d.state === 'online').length} tone="text-ok" />
            <Stat icon={Shield} label="Groups" value={new Set(DEVICES.map(d => d.group)).size} tone="text-accent-hi" />
            <Stat icon={Boxes} label="Total devices" value={DEVICES.length} tone="text-ink" />
          </div>

          <div class="rounded-card border border-line bg-surface overflow-hidden">
            <table class="w-full text-[13px]">
              <thead>
                <tr class="text-ink-dim text-left border-b border-line">
                  <th class="px-3 font-medium h-[var(--row-h)]">Device</th>
                  <th class="px-3 font-medium">Group</th>
                  <th class="px-3 font-medium">OS</th>
                  <th class="px-3 font-medium">Address</th>
                  <th class="px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(d => (
                  <tr key={d.name}
                    onClick={() => setSelected(d)}
                    class={`h-[var(--row-h)] border-b border-line/50 last:border-0 cursor-pointer
                            ${selected?.name === d.name ? 'bg-hover' : 'hover:bg-hover'} transition-colors`}>
                    <td class="px-3">
                      <span class="flex items-center gap-2.5">
                        <span class={`w-2 h-2 rounded-full shrink-0 ${dot[d.state]}`} />
                        <d.icon size={16} class="text-ink-dim shrink-0" />
                        <span class="font-medium">{d.name}</span>
                      </span>
                    </td>
                    <td class="px-3 text-ink-dim">{d.group}</td>
                    <td class="px-3 text-ink-dim">{d.os}</td>
                    <td class="px-3 text-ink-dim font-mono text-[12px]">{d.ip}</td>
                    <td class="px-3">
                      <span class="flex justify-end gap-1 text-ink-dim">
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Power"><Power size={15} /></button>
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Terminal"><Terminal size={15} /></button>
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Files"><Files size={15} /></button>
                        <ChevronRight size={15} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <aside class="rounded-card border border-line bg-surface p-[var(--pad-card)] self-start">
          <h2 class="text-[13px] font-semibold mb-2">{selected ? selected.name : 'No device selected'}</h2>
          {selected && (
            <dl class="text-[13px] grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-ink-dim">
              <dt>State</dt><dd class="text-ink capitalize">{selected.state}</dd>
              <dt>Group</dt><dd class="text-ink">{selected.group}</dd>
              <dt>OS</dt><dd class="text-ink">{selected.os}</dd>
              <dt>Address</dt><dd class="text-ink font-mono">{selected.ip}</dd>
            </dl>
          )}
          <p class="mt-3 text-[12px] text-ink-dim leading-relaxed">
            Theme + density are CSS-token driven and persisted — components never hard-code colors.
            Real device data arrives via <code class="font-mono">control.ashx</code> wiring next.
          </p>
        </aside>
      </main>
    </div>
  )
}

function Stat(props: { icon: any; label: string; value: number; tone: string }) {
  const I = props.icon
  return (
    <div class="rounded-card border border-line bg-surface px-4 py-3 flex items-center gap-3">
      <I size={18} class={props.tone} />
      <div>
        <div class="text-[11px] uppercase tracking-wide text-ink-dim">{props.label}</div>
        <div class="text-[17px] font-semibold leading-tight">{props.value}</div>
      </div>
    </div>
  )
}
