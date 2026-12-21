import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  Monitor, Laptop, Server, Smartphone, Boxes, Search, Moon, Sun,
  Rows3, Rows4, Power, Terminal, Files, ChevronRight, Activity, Shield, LogIn, Wifi, WifiOff,
  RotateCcw, MoonStar, OctagonX
} from 'lucide-preact'
import { McClient, normalizeDevices, type McDevice } from './mcclient'
import { openAgentTerminal, protocolForDevice, type TerminalHandle } from './terminal'
import { openFileSession, fmtSize, type FileEntry } from './files'

const iconFor = (d: McDevice) =>
  d.agentId === 17 ? Smartphone : (d.icon === 1 ? Server : d.icon === 2 ? Laptop : Monitor)

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>((localStorage.getItem('mc.theme') as 'dark' | 'light') ?? 'dark')
  const [density, setDensity] = useState<'comfortable' | 'compact'>((localStorage.getItem('mc.density') as any) ?? 'comfortable')
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('mc.theme', theme) }, [theme])
  useEffect(() => { document.documentElement.dataset.density = density; localStorage.setItem('mc.density', density) }, [density])

  const [connected, setConnected] = useState(false)
  const [devices, setDevices] = useState<McDevice[]>([])
  const [serverName, setServerName] = useState('')
  const clientRef = useRef<McClient | null>(null)
  const gotData = useRef(false)

  // Live wiring: cookie session -> control.ashx (server pushes serverinfo/userinfo on open)
  useEffect(() => {
    const c = new McClient()
    clientRef.current = c
    let meshes: any[] = []
    let poll: any = 0
    c.on('serverinfo', (m) => setServerName(m.serverinfo?.name ?? ''))
    c.on('meshes', (m) => { meshes = m.meshes ?? []; c.request('nodes') })
    c.on('nodes', (m) => { gotData.current = true; setDevices(normalizeDevices(m.nodes ?? {}, meshes)); setConnected(true) })
    // Real-time pushes from the server (verified against live wire capture)
    c.on('event', (m) => {
      const e = m.event
      if (!e || !e.nodeid) return
      if (e.action === 'connected' || e.action === 'disconnected') {
        setDevices(ds => ds.map(d => d.id === e.nodeid ? { ...d, online: e.action === 'connected', power: (e.pwr != null) ? e.pwr : d.power } : d))
      } else if (e.action === 'agentpower' || (e.action === 'power' && e.pwr != null)) {
        setDevices(ds => ds.map(d => d.id === e.nodeid ? { ...d, power: e.pwr } : d))
      } else if (e.action === 'addchange' || e.action === 'deleted' || e.action === 'meshchange') {
        c.request('meshes') // group/device roster changed -> reconcile
      }
    })
    ;(async () => {
      const ok = await c.connect()
      if (!ok) { setConnected(false); return }
      c.request('serverinfo'); c.request('meshes')
      setTimeout(() => { if (!gotData.current) setConnected(false) }, 4000) // session cookie missing/expired -> show login
      poll = setInterval(() => { if (gotData.current) c.request('meshes') }, 60000) // 60s safety-net reconcile; state changes arrive via push events
    })()
    return () => { clearInterval(poll); c.close() }
  }, [])

  const [powerMenuFor, setPowerMenuFor] = useState<McDevice | null>(null)
  const powerMenuPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const [pendingPower, setPendingPower] = useState<{ dev: McDevice, type: number, label: string } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [termDev, setTermDev] = useState<McDevice | null>(null)
  const termHolder = useRef<HTMLDivElement | null>(null)
  const termHandle = useRef<TerminalHandle | null>(null)

  const [filesDev, setFilesDev] = useState<McDevice | null>(null)
  const [fileList, setFileList] = useState<FileEntry[] | null>(null)
  const [filePath, setFilePath] = useState<string[]>([])
  const [fileBusy, setFileBusy] = useState<string | null>(null)
  const fileSess = useRef<any>(null)

  useEffect(() => {
    if (!filesDev || !clientRef.current) return
    const c = clientRef.current
    const sess = openFileSession(c, filesDev.id)
    fileSess.current = sess
    setFileList(null); setFilePath([])
    sess.ready().then(async () => {
      const r = await sess.ls('/')
      setFileList(r.files || []); setFilePath([''])
    }).catch(() => setToast('File session failed'))
    return () => { sess.close(); fileSess.current = null }
  }, [filesDev])

  async function navFiles(path: string[]) {
    if (!fileSess.current) return
    setFileBusy('listing')
    try {
      const joined = '/' + path.filter(Boolean).join('/')
      const r = await fileSess.current.ls(joined)
      setFileList(r.files || []); setFilePath(path.length ? path : [''])
    } catch { setToast('Cannot open folder') }
    setFileBusy(null)
  }

  async function downloadFile(f: FileEntry) {
    if (!fileSess.current) return
    const path = '/' + filePath.filter(Boolean).join('/') + '/' + f.n
    setFileBusy('download ' + f.n)
    try {
      const blob = await fileSess.current.download(path, (got: number, total: number) => { if (total) setFileBusy(`download ${f.n} (${Math.round(got * 100 / total)}%)`) })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.n; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      setToast('Downloaded ' + f.n)
    } catch { setToast('Download failed') }
    setFileBusy(null)
  }

  async function deleteFile(f: FileEntry) {
    if (!fileSess.current) return
    try { await fileSess.current.rm('/' + filePath.filter(Boolean).join('/'), f.n); navFiles(filePath); setToast('Deleted ' + f.n) } catch { setToast('Delete failed') }
  }

  useEffect(() => {
    if (!termDev || !termHolder.current || !clientRef.current) return
    const c = clientRef.current
    const nodeid = termDev.id, protocol = protocolForDevice(termDev.agentId)
    const announce = (nid: string, rurl: string) => c.send({ action: 'msg', type: 'tunnel', nodeid: nid, value: rurl, usage: 1 }) // agent channel id, always 1 (meshctrl-proven)
    termHandle.current = openAgentTerminal(termHolder.current, {
      nodeid, protocol,
      getAuthCookies: (cb) => {
        const off = c.on('authcookie', (m) => { cb(m.cookie, m.rcookie); off() })
        setTimeout(() => off(), 8000)
        c.send({ action: 'authcookie', nodeid })
      }
    }, announce, (s) => { if (s.startsWith('closed') || s === 'error') setToast('Terminal session ended') })
    return () => { termHandle.current?.dispose(); termHandle.current = null }
  }, [termDev, filesDev])

  function sendPower(dev: McDevice, actiontype: number) {
    const c = clientRef.current
    if (!c) return
    const off = c.on('poweraction', (m) => { if (m.responseid === 'power') { setToast(m.result === 'ok' ? 'Power command delivered to ' + dev.name : 'Power command failed: ' + (m.result ?? 'error')); setTimeout(() => setToast(null), 4000); off() } })
    c.send({ action: 'poweraction', nodeids: [dev.id], actiontype, responseid: 'power' })
    setPendingPower(null)
  }

  // Keyboard: Cmd/Ctrl-K focuses search, Esc closes overlays
  const searchRef = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select() }
      if (e.key === 'Escape') { if (filesDev) { setFilesDev(null); return } if (termDev) { setTermDev(null); return } setPowerMenuFor(null); setPendingPower(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [termDev, filesDev])

  async function doLogin(user: string, pass: string) {
    const ok = await clientRef.current!.login(user, pass)
    if (ok) location.reload()
    return ok
  }

  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<McDevice | null>(null)
  const [details, setDetails] = useState<Record<string, any>>({})

  // per-device detail requests (getsysinfo/getnetworkinfo/lastconnect/events verified live against the wire)
  useEffect(() => {
    const c = clientRef.current
    if (!selected || !c) return
    c.request('getsysinfo', { nodeid: selected.id })
    c.request('getnetworkinfo', { nodeid: selected.id })
    c.request('lastconnect', { nodeid: selected.id })
    c.request('events', { nodeid: selected.id })
  }, [selected?.id])

  useEffect(() => {
    const c = clientRef.current
    if (!c) return
    const merge = (nodeid: string, patchObj: any) =>
      setDetails(ds => ({ ...ds, [nodeid]: { ...(ds[nodeid] || {}), ...patchObj } }))
    const offs = [
      c.on('getsysinfo', (m) => { if (m.nodeid) { merge(m.nodeid, { sys: m.sysinfo ?? (m.hardware || m.os ? m : null) }) } }),
      c.on('getnetworkinfo', (m) => { if (m.nodeid) { merge(m.nodeid, { net: m.netif2 ?? null }) } }),
      c.on('lastconnect', (m) => { if (m.nodeid) { merge(m.nodeid, { last: { time: m.time, addr: m.addr } }) } }),
      c.on('events', (m) => { if (m.nodeid) { merge(m.nodeid, { events: (m.events ?? []).slice(0, 8) }) } }),
    ]
    return () => { offs.forEach(off => off()) }
  }, [connected])
  const rows = useMemo(() =>
    devices.filter(d => !q || (d.name + d.group + d.os).toLowerCase().includes(q.toLowerCase())), [q, devices])
  const groups = useMemo(() => [...new Set(devices.map(d => d.group))], [devices])

  return (
    <div class="min-h-screen bg-canvas text-ink">
      <header class="h-14 border-b border-line bg-surface flex items-center gap-3 px-4 sticky top-0 z-10">
        <span class="flex items-center gap-2 font-semibold text-[15px]">
          <Boxes size={20} class="text-accent-hi" /> MeshCentral
          {serverName && <span class="text-[11px] font-normal text-ink-dim ml-1">@ {serverName}</span>}
        </span>
        <div class="flex-1 max-w-md ml-4 relative">
          <Search size={15} class="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-dim" />
          <input
            ref={searchRef}
            value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            placeholder="Search devices, groups, OS…  (⌘K)"
            class="w-full h-[var(--input-h)] pl-8 pr-3 rounded-md bg-raised border border-line text-[13px]
                   placeholder:text-ink-dim focus:outline-none focus:border-accent" />
        </div>
        <div class="ml-auto flex items-center gap-1.5 text-ink-dim">
          <span title={connected ? 'Connected' : 'Not connected'} class={`p-1.5 ${connected ? 'text-ok' : 'text-bad'}`}>
            {connected ? <Wifi size={16} /> : <WifiOff size={16} />}
          </span>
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

      {!connected && (
        <div class="max-w-sm mx-auto mt-24 p-6 rounded-card border border-line bg-surface grid gap-3">
          <h2 class="text-[15px] font-semibold flex items-center gap-2"><LogIn size={16} class="text-accent-hi" /> Sign in</h2>
          <LoginForm onLogin={doLogin} />
        </div>
      )}

      {connected && (
      <main class="p-[var(--pad-card)] grid gap-[var(--gap)] lg:grid-cols-[1fr_20rem] items-start">
        <div class="grid gap-[var(--gap)]">
          <div class="grid grid-cols-3 gap-[var(--gap)]">
            <Stat icon={Activity} label="Online" value={devices.filter(d => d.online).length} tone="text-ok" />
            <Stat icon={Shield} label="Groups" value={groups.length} tone="text-accent-hi" />
            <Stat icon={Boxes} label="Total devices" value={devices.length} tone="text-ink" />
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
                {rows.length === 0 && (
                  <tr><td colspan={5} class="px-3 text-center text-ink-dim py-8">No devices yet — install an agent to get started.</td></tr>
                )}
                {rows.map(d => (
                  <tr key={d.id} onClick={() => setSelected(d)}
                    class={`h-[var(--row-h)] border-b border-line/50 last:border-0 cursor-pointer
                            ${selected?.id === d.id ? 'bg-hover' : 'hover:bg-hover'} transition-colors`}>
                    <td class="px-3">
                      <span class="flex items-center gap-2.5">
                        <span class={`w-2 h-2 rounded-full shrink-0 ${d.online ? 'bg-ok' : 'bg-bad'}`} />
                        <DeviceIcon d={d} />
                        <span class="font-medium">{d.name}</span>
                      </span>
                    </td>
                    <td class="px-3 text-ink-dim">{d.group}</td>
                    <td class="px-3 text-ink-dim">{d.os}</td>
                    <td class="px-3 text-ink-dim font-mono text-[12px]">{d.ip}</td>
                    <td class="px-3">
                      <span class="flex justify-end gap-1 text-ink-dim">
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Power"
                          onClick={(ev) => { ev.stopPropagation(); const r = (ev.currentTarget as HTMLElement).getBoundingClientRect()
                            powerMenuPosRef.current = { x: Math.min(r.right - 176, window.innerWidth - 200), y: r.bottom + 6 }
                            setPowerMenuFor(d) }}><Power size={15} /></button>
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Terminal"
                          onClick={(ev) => { ev.stopPropagation(); if (d.online) setTermDev(d) }}><Terminal size={15} /></button>
                        <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Files"
                          onClick={(ev) => { ev.stopPropagation(); if (d.online) setFilesDev(d) }}><Files size={15} /></button>
                        <ChevronRight size={15} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <aside class="rounded-card border border-line bg-surface p-[var(--pad-card)] self-start sticky top-[4.5rem]">
          {selected
            ? <DetailPane dev={selected} detail={details[selected.id]} />
            : <div class="text-[13px] text-ink-dim">Select a device to see details.<p class="mt-3 text-[12px] leading-relaxed">
                Live via <code class="font-mono">control.ashx</code> — push events for state changes, 60 s roster reconcile.</p></div>}
        </aside>
      </main>
      )}

      {powerMenuFor && (
        <div class="fixed inset-0 z-20" onClick={() => setPowerMenuFor(null)}>
          <div ref={(el: any) => { if (el) { el.style.left = powerMenuPosRef.current.x + 'px'; el.style.top = powerMenuPosRef.current.y + 'px' } }}
            class="absolute rounded-card border border-line bg-surface shadow-lg py-1 text-[13px] min-w-[11rem]"
            onClick={(ev) => ev.stopPropagation()}>
            <div class="px-3 py-1.5 text-[11px] uppercase tracking-wide text-ink-dim">{powerMenuFor.name}</div>
            <PowerItem label="Sleep" icon={MoonStar} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 4, label: 'Sleep' }); setPowerMenuFor(null) }} />
            <PowerItem label="Restart" icon={RotateCcw} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 8, label: 'Restart' }); setPowerMenuFor(null) }} />
            <PowerItem label="Reset (hard)" icon={Power} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 3, label: 'Reset (hard)' }); setPowerMenuFor(null) }} />
            <PowerItem label="Power off" icon={OctagonX} danger onClick={() => { setPendingPower({ dev: powerMenuFor, type: 2, label: 'Power off' }); setPowerMenuFor(null) }} />
          </div>
        </div>
      )}

      {pendingPower && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setPendingPower(null)}>
          <div class="rounded-card border border-line bg-surface p-5 max-w-sm grid gap-3" onClick={(ev) => ev.stopPropagation()}>
            <div class="flex items-center gap-2 font-semibold text-[14px]">
              {pendingPower.dev.online
                ? <><Power size={16} class="text-warn" /> Confirm {pendingPower.label}</>
                : <><Power size={16} class="text-ink-dim" /> Device is offline</>}
            </div>
            <p class="text-[13px] text-ink-dim leading-relaxed">
              Send <b class="text-ink">{pendingPower.label}</b> to <b class="text-ink">{pendingPower.dev.name}</b>?
              {!pendingPower.dev.online && ' This device is not connected — the command will be dropped.'}
            </p>
            <div class="flex justify-end gap-2">
              <button onClick={() => setPendingPower(null)}
                class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button onClick={() => sendPower(pendingPower.dev, pendingPower.type)}
                class={`h-[var(--input-h)] px-3 rounded-md text-[13px] font-medium text-white ${pendingPower.type === 2 ? 'bg-bad hover:opacity-90' : 'bg-accent hover:bg-accent-hi'}`}>
                {pendingPower.label}
              </button>
            </div>
          </div>
        </div>
      )}

      {filesDev && (
        <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
          <div class="h-10 px-3 flex items-center gap-1 border-b border-line bg-raised text-[13px] shrink-0">
            <Files size={14} class="text-accent-hi mr-1" />
            <span class="font-medium mr-2">{filesDev.name}</span>
            <button class="px-1.5 rounded hover:bg-hover" title="Up" onClick={() => { if (filePath.length > 1) navFiles(filePath.slice(0, -1)) }}>:..</button>
            {filePath.map((seg, i) => (
              <span class="flex items-center">
                <span class="text-ink-dim">/</span>
                <button class="px-1 rounded hover:bg-hover text-ink-soft" onClick={() => navFiles(filePath.slice(0, i + 1))}>{seg || 'root'}</button>
              </span>
            ))}
            {fileBusy && <span class="ml-3 text-accent-hi text-[12px]">{fileBusy}</span>}
            <button class="ml-auto p-1 rounded hover:bg-hover" onClick={() => setFilesDev(null)} title="Close (Esc)"><span class="text-[13px]">Close</span></button>
          </div>
          <div class="flex-1 overflow-auto">
            {!fileList && <div class="p-4 text-ink-dim text-[13px]">Opening file session…</div>}
            {fileList && fileList.length === 0 && <div class="p-4 text-ink-dim text-[13px]">Empty folder</div>}
            {fileList && fileList.length > 0 && (
              <table class="w-full text-[13px]">
                <thead class="sticky top-0 bg-raised text-ink-dim"><tr><th class="text-left px-3 py-1.5 font-medium">Name</th><th class="text-right px-3 py-1.5 font-medium w-24">Size</th><th class="text-right px-3 py-1.5 font-medium w-28">Modified</th><th class="text-right px-3 py-1.5 font-medium w-24">Actions</th></tr></thead>
                <tbody>
                  {fileList.map((f) => (
                    <tr class="border-b border-line/50 last:border-0 hover:bg-hover">
                      <td class="px-3 py-1.5 cursor-pointer" onClick={() => f.d && navFiles([...filePath, f.n])}>
                        <span class="flex items-center gap-2">{f.d ? <Boxes size={14} class="text-accent-hi" /> : <Files size={14} class="text-ink-dim" />}<span class={f.d ? 'font-medium' : ''}>{f.n}</span></span>
                      </td>
                      <td class="px-3 py-1.5 text-right text-ink-dim tabular-nums">{f.s != null ? fmtSize(f.s) : ''}</td>
                      <td class="px-3 py-1.5 text-right text-ink-dim text-[12px]">{f.t ?? ''}</td>
                      <td class="px-3 py-1.5 text-right">
                        {!f.d && <button class="p-1 rounded hover:bg-raised text-ink-soft mr-1" title="Download" onClick={() => downloadFile(f)}>DL</button>}
                        <button class="p-1 rounded hover:bg-raised text-bad" title="Delete" onClick={() => deleteFile(f)}>Del</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {termDev && (
        <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
          <div class="h-10 px-3 flex items-center gap-2 border-b border-line bg-raised text-[13px] shrink-0">
            <Terminal size={14} class="text-accent-hi" />
            <span class="font-medium">{termDev.name}</span>
            <span class="text-ink-dim text-[12px]">agent terminal · p{protocolForDevice(termDev.agentId)}</span>
            <button class="ml-auto p-1 rounded hover:bg-hover" onClick={() => setTermDev(null)} title="Close (Esc)">
              <span class="text-[13px]">Close</span>
            </button>
          </div>
          <div ref={termHolder} class="flex-1 min-h-0" />
        </div>
      )}

      {toast && (
        <div class="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 rounded-md border border-line bg-raised px-4 py-2 text-[13px] shadow-lg">{toast}</div>
      )}
    </div>
  )
}

function PowerItem(props: { label: string; icon: any; danger?: boolean; onClick: () => void }) {
  const I = props.icon
  return (
    <button onClick={props.onClick}
      class={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left hover:bg-hover transition-colors ${props.danger ? 'text-bad' : ''}`}>
      <I size={14} /> {props.label}
    </button>
  )
}

function DeviceIcon(props: { d: McDevice }) {
  const I = iconFor(props.d)
  return <I size={16} class="text-ink-dim shrink-0" />
}

function LoginForm(props: { onLogin: (u: string, p: string) => Promise<boolean> }) {
  const [u, setU] = useState('admin'); const [p, setP] = useState(''); const [err, setErr] = useState(false)
  // Rate limit policy comes from the server (GET /loginpolicy — reflects Settings.MaxInvalidLogin);
  // nothing here hard-codes attempt counts or durations.
  const [rl, setRl] = useState<{ enabled: boolean; count?: number; windowMinutes?: number; lockMinutes?: number | null; locked?: boolean; retryAfterSeconds?: number; attemptsRemaining?: number } | null>(null)
  const [lockLeft, setLockLeft] = useState(0)
  const pollPolicy = () => fetch('/loginpolicy' + (u ? '?user=' + encodeURIComponent(u) : ''), { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setRl).catch(() => {})
  useEffect(() => { pollPolicy() }, [])
  useEffect(() => {
    if (!rl?.locked) { setLockLeft(0); return }
    setLockLeft(rl.retryAfterSeconds ?? 0)
    const t = setInterval(() => setLockLeft(s => { if (s <= 1) { clearInterval(t); pollPolicy() } return Math.max(0, s - 1) }), 1000)
    return () => clearInterval(t)
  }, [rl?.locked, rl?.retryAfterSeconds])
  const locked = !!rl?.locked
  const mmss = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
  const submit = async (e: Event) => {
    e.preventDefault()
    if (locked) return
    const ok = await props.onLogin(u, p)
    setErr(!ok)
    if (!ok) pollPolicy()
  }
  return (
    <form class="grid gap-2 text-[13px]" onSubmit={submit}>
      <input value={u} onInput={(ev) => setU((ev.target as HTMLInputElement).value)} autocomplete="username" placeholder="username"
        class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line focus:outline-none focus:border-accent" disabled={locked} />
      <input type="password" value={p} onInput={(ev) => setP((ev.target as HTMLInputElement).value)} autocomplete="current-password" placeholder="password"
        class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line focus:outline-none focus:border-accent" disabled={locked} />
      {locked && <div class="text-bad text-[12px]">Too many failed attempts. Locked — try again in {mmss(lockLeft)}.</div>}
      {!locked && err && <div class="text-bad text-[12px]">Login failed.{rl?.enabled && rl.attemptsRemaining != null && rl.attemptsRemaining < (rl.count ?? 0) ? ` ${rl.attemptsRemaining} of ${rl.count} attempts remaining in this ${rl.windowMinutes}-minute window.` : ''}</div>}
      <button class="h-[var(--input-h)] rounded-md bg-accent hover:bg-accent-hi text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed" disabled={locked}>Sign in</button>
    </form>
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

function fmtTime(t?: number) { return t ? new Date(t).toLocaleString() : '—' }

function DetailPane(props: { dev: McDevice; detail?: any }) {
  const { dev, detail } = props
  const sys = detail?.sys
  const ids = sys?.hardware?.identifiers
  const os = sys?.os
  const mem = sys?.hardware?.memory
  const net = detail?.net
  return (
    <div class="grid gap-3 text-[13px]">
      <div class="flex items-center gap-2">
        <span class={`w-2 h-2 rounded-full ${dev.online ? 'bg-ok' : 'bg-bad'}`} />
        <h2 class="font-semibold text-[14px]">{dev.name}</h2>
      </div>

      <Section title="Summary">
        <KV k="Group" v={dev.group} />
        <KV k="OS" v={dev.os} />
        <KV k="IP" v={dev.ip} mono />
        <KV k="State" v={dev.online ? 'Online' : 'Offline'} />
        {detail?.last && <KV k="Last seen" v={fmtTime(detail.last.time)} />}
        {detail?.last?.addr && <KV k="Endpoint" v={detail.last.addr} mono />}
      </Section>

      {ids && (
        <Section title="Hardware">
          {ids.cpu_name && <KV k="CPU" v={ids.cpu_name} />}
          {mem?.total_physical && <KV k="Memory" v={(mem.total_physical / 1048576).toFixed(1) + ' GB'} />}
          {ids.product_name && <KV k="Model" v={ids.product_name} />}
          {ids.bios_vendor && <KV k="BIOS" v={ids.bios_vendor + ' ' + (ids.bios_version ?? '')} />}
          {os?.release && <KV k="Kernel" v={os.platform + ' ' + os.release} />}
        </Section>
      )}

      {net && (
        <Section title="Network">
          {Object.entries(net).slice(0, 4).map(([name, addrs]: [string, any]) => {
            const a = Array.isArray(addrs) ? addrs.find((x: any) => x.family === 'IPv4' && x.address !== '127.0.0.1') ?? (Array.isArray(addrs) ? addrs[0] : null) : null
            return <KV key={name} k={name} v={a ? `${a.address}${a.mac ? ' · ' + a.mac : ''}` : '—'} mono />
          })}
        </Section>
      )}

      {detail?.events?.length > 0 && (
        <Section title="Recent events">
          {detail.events.map((e: any, i: number) => (
            <div key={i} class="flex gap-2 py-0.5 text-[12px]">
              <span class={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${e.action === 'disconnected' || e.action === 'failedaccess' ? 'bg-bad' : e.action === 'connected' ? 'bg-ok' : 'bg-ink-dim'}`} />
              <span class="text-ink-dim leading-snug">{(e.msg ?? e.action ?? '').slice(0, 90)}</span>
            </div>
          ))}
        </Section>
      )}

      {dev.agentId >= 0 && <div class="text-[11px] text-ink-dim">Agent #{dev.agentId}{!sys && ' — fetching system info…'}</div>}
    </div>
  )
}

function Section(props: { title: string; children: any }) {
  return (
    <div class="grid gap-1">
      <div class="text-[11px] uppercase tracking-wide text-ink-dim font-medium">{props.title}</div>
      <dl class="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">{props.children}</dl>
    </div>
  )
}

function KV(props: { k: string; v: any; mono?: boolean }) {
  return (
    <>
      <dt class="text-ink-dim">{props.k}</dt>
      <dd class={`truncate text-ink ${props.mono ? 'font-mono text-[12px]' : ''}`} title={String(props.v)}>{props.v}</dd>
    </>
  )
}