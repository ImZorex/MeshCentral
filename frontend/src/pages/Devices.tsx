import { Fragment } from 'preact'
import { createPortal } from 'preact/compat'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {Monitor, Laptop, Server, Smartphone, Boxes, Power, Terminal, Files, Keyboard, Lock as LockIcon, Unlock, ChevronRight, MoonStar, RotateCcw, OctagonX, MonitorPlay, X, Trash2, Network, Package, Pencil, Settings2, Download, Columns3, SquareTerminal, Cpu, Users, MessageSquare, Folder, File, HardDrive, Scissors, ClipboardPaste, Download as DownloadIcon, Copy as CopyIcon, ArrowUp, Home, RefreshCw} from 'lucide-preact'
import type { McClient, McDevice } from '../mcclient'
import { useSort, SortHeader } from '../sort'
import { openAgentTerminal, protocolForDevice, type TerminalHandle } from '../terminal'
import { openFileSession, fmtSize, type FileEntry } from '../files'
import { openAgentDesktop } from '../desktop'
import { ServicesPanel } from '../ServicesPanel'
import { ConsolePanel } from '../ConsolePanel'
import { AmtConsole } from '../AmtConsole'
import { runConsole, parsePs } from '../console'
import { RegistryPanel } from '../RegistryPanel'
import { SoftwarePanel } from '../SoftwarePanel'
import { FloatingWindow } from '../FloatingWindow'

export interface Portal {
  client: McClient | null
  devices: McDevice[]
  connected: boolean
  toast: (s: string) => void
  selfId?: string
}

const iconFor = (d: McDevice) =>
  d.agentId === 17 ? Smartphone : (d.icon === 1 ? Server : d.icon === 2 ? Laptop : Monitor)

const isWindows = (d: McDevice) => /windows/i.test(d.os ?? '') || d.agentId === 1

interface Win { wid: number; kind: string; dev: McDevice }
let widSeq = 0


// ---- Device View Columns (port of legacy deviceViewSettings.devsCols) ----
const AGENTS = ["Unknown", "Windows 32bit console", "Windows 64bit console", "Windows 32bit service", "Windows 64bit service", "Linux 32bit", "Linux 64bit", "MIPS", "XENx86", "Android", "Linux ARM", "macOS x86-32bit", "Android x86", "PogoPlug ARM", "Android", "Linux Poky x86-32bit", "macOS x86-64bit", "ChromeOS", "Linux Poky x86-64bit", "Linux NoKVM x86-32bit", "Linux NoKVM x86-64bit", "Windows MinCore console", "Windows MinCore service", "NodeJS", "ARM-Linaro", "ARMv6l / ARMv7l", "ARMv8 64bit", "ARMv6l / ARMv7l / NoKVM", "MIPS24KC (OpenWRT)", "Apple Silicon", "FreeBSD x86-64", "Unknown", "Linux ARM 64 bit", "Alpine Linux x86 64 Bit (MUSL)", "Assistant (Windows)", "Armada370 - ARM32/HF (libc/2.26)", "OpenWRT x86-64", "OpenBSD x86-64", "Unknown", "Unknown", "MIPSEL24KC (OpenWRT)", "ARMADA/CORTEX-A53/MUSL (OpenWRT)", "Windows ARM 64bit console", "Windows ARM 64bit service", "ARMVIRT32 (OpenWRT)", "RISC-V 64bit", "Apple iOS"]
const AGENTS_NO = ['', '', '', '', 'Windows', '', 'Linux', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Apple']
export interface ColDef { k: string; label: string; sortable?: boolean }
const COLDEFS: ColDef[] = [
  { k: 'group', label: 'Group', sortable: true },
  { k: 'os', label: 'OS', sortable: true },
  { k: 'ip', label: 'Address', sortable: true },
  { k: 'wan', label: 'WAN IP' },
  { k: 'lan', label: 'LAN IP' },
  { k: 'user', label: 'Logged In Users' },
  { k: 'conn', label: 'Connectivity' },
  { k: 'lastseen', label: 'Last Seen' },
  { k: 'amtstate', label: 'Intel AMT' },
  { k: 'agtype', label: 'Agent Type', sortable: true },
  { k: 'agver', label: 'Agent Version' },
  { k: 'desc', label: 'Description', sortable: true },
  { k: 'tags', label: 'Tags', sortable: true },
  { k: 'av', label: 'Windows AV' },
  { k: 'wu', label: 'Windows Update' },
  { k: 'fw', label: 'Windows Firewall' },
  { k: 'bootup', label: 'Last Boot Up Time' },
  { k: 'idle', label: 'Idle Time' },
  { k: 'amthost', label: 'AMT Host' },
]
const COLS_DEFAULT = ['group', 'os', 'ip', 'user', 'conn', 'lastseen']
const DEVLS_KEY = '_spaDeviceViewCols'

// Cohesive in-app confirmation card (same shell as the user/group delete gates) —
// replaces every window.confirm so destructive actions feel consistent.
export function ConfirmCard(props: { title: string; body: string; danger?: boolean; yesLabel?: string; onYes: () => void; onNo: () => void }) {
  return (
    <div class="fixed inset-0 z-40 bg-black/40 flex items-center justify-center" onClick={props.onNo}>
      <div class="rounded-card border border-line bg-surface p-5 max-w-sm grid gap-3" onClick={(e) => e.stopPropagation()}>
        <div class="text-[14px] font-semibold">{props.title}</div>
        <div class="text-[12px] text-ink-soft leading-relaxed">{props.body}</div>
        <div class="flex justify-end gap-2 pt-1">
          <button onClick={props.onNo} class="h-7 px-3 rounded-md border border-line text-[12px] hover:bg-hover">Cancel</button>
          <button onClick={props.onYes} class={"h-7 px-3 rounded-md text-[12px] " + (props.danger ? 'bg-bad/90 hover:bg-bad text-white' : 'bg-accent hover:bg-accent-hi text-white')}>{props.yesLabel ?? (props.danger ? 'Delete' : 'Confirm')}</button>
        </div>
      </div>
    </div>
  )
}

export function DevicesPage(props: { portal: Portal; groups?: { id: string; name: string }[] }) {
  const { portal } = props
  const { client, devices } = portal
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<McDevice | null>(null)
  const [details, setDetails] = useState<Record<string, any>>({})
  const [wins, setWins] = useState<Win[]>([])
  const [sel, setSel] = useState<Record<string, McDevice>>({})
  const [bulkOp, setBulkOp] = useState('power-reset')
  const [upWin, setUpWin] = useState('')
  const [upLin, setUpLin] = useState('')
  const [upMkDir, setUpMkDir] = useState(true)
  const [upOver, setUpOver] = useState(false)
  const upFilesRef = useRef<HTMLInputElement>(null)
  const [bulkArg, setBulkArg] = useState('')
  const selList = Object.values(sel)
  const [powerMenuFor, setPowerMenuFor] = useState<McDevice | null>(null)
  const powerMenuPosRef = useRef({ x: 0, y: 0 })
  const [pendingPower, setPendingPower] = useState<{ dev: McDevice, type: number, label: string } | null>(null)
  const [cdlg, setCdlg] = useState<null | { title: string; body: string; ids: string[]; kind: 'del' | 'uninst' }>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)

  function openWin(kind: string, dev: McDevice) { setWins(ws => [...ws, { wid: ++widSeq, kind, dev }]) }
  function closeWin(wid: number) { setWins(ws => ws.filter(w => w.wid !== wid)) }

  const filtered = useMemo(() =>
    devices.filter(d => !q || (d.name + d.group + d.os + d.ip + (d.tags || '') + (d.desc || '')).toLowerCase().includes(q.toLowerCase())), [q, devices])
  const su = useSort(filtered, { name: (d: McDevice) => d.name, group: (d: McDevice) => d.group, os: (d: McDevice) => d.os, ip: (d: McDevice) => d.ip, tags: (d: McDevice) => d.tags ?? '', desc: (d: McDevice) => d.desc ?? '' }, 'name')
  const rows = su.sorted
  const [devCols, setDevCols] = useState<string[]>(() => { try { const v = JSON.parse(localStorage.getItem(DEVLS_KEY) || 'null'); return Array.isArray(v) ? v : COLS_DEFAULT } catch { return COLS_DEFAULT } })
  const [colMenu, setColMenu] = useState(false)
  const [lastcon, setLastcon] = useState<Record<string, number>>({})
  const lastconAsked = useRef(false)
  useEffect(() => {
    if (!client || !devCols.includes('lastseen') || lastconAsked.current) return
    lastconAsked.current = true
    const off = client.on('lastconnects', (m: any) => { if (m && m.lastconnects) setLastcon(m.lastconnects) })
    client.send({ action: 'lastconnects' })
    setTimeout(() => { off() }, 10000)
  })
  function colsToggle(k: string) {
    setDevCols(cs => { const n = cs.includes(k) ? cs.filter(x => x !== k) : [...cs, k]
      localStorage.setItem(DEVLS_KEY, JSON.stringify(n)); return n })
  }
  const visibleCols = () => COLDEFS.filter(c => devCols.includes(c.k))
  function secStr(x: number) { const m = Math.floor(x / 60); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm' }
  function wscCell(v: string | undefined) {
    if (v == null) return <span class="text-ink-dim">—</span>
    return v === 'OK' ? <span class="text-ok">OK</span> : <span class="text-bad">{v}</span>
  }
  function connCell(r: any) {
    const bits = r.conn ?? 0; const st: any[] = []
    if (bits & 1) st.push(r.porttype === 'PDU' ? 'Switch' : r.porttype === 'KVM' ? 'IP-KVM' : 'Agent')
    if (bits & 2) st.push('CIRA'); else if (bits & 4) st.push('AMT')
    return st.length ? <span class="text-ink">{st.join(' + ')}</span> : <span class="text-ink-dim">—</span>
  }
  function colCell(d: McDevice, k: string) {
    const r = d.raw ?? {}
    switch (k) {
      case 'group': return <td class="px-3 text-ink-dim">{d.group}</td>
      case 'os': return <td class="px-3 text-ink-dim">{d.os}</td>
      case 'ip': return <td class="px-3 text-ink-dim font-mono text-[12px]">{d.ip}</td>
      case 'wan': return <td class="px-3 text-ink-dim font-mono text-[12px]">{r.wanIP || ((r.mtype === 1 || r.mtype === 3) ? r.host : '') || '—'}</td>
      case 'lan': return <td class="px-3 text-ink-dim font-mono text-[12px]">{r.defaultRouteIp || r.defaultRouteIp6 || '—'}</td>
      case 'user': {
        const us: string[] = Array.isArray(r.users) ? r.users : []
        if (!us.length) return <td class="px-3 text-ink-dim">—</td>
        if (us.length > 1) return <td class="px-3 text-ink-dim" title={us.join(', ')}>{us.length} users</td>
        const u = us[0]; return <td class="px-3 text-ink-dim" title={u}>{u.split('\\').pop() ?? u}</td>
      }
      case 'conn': return <td class="px-3 text-ink-dim text-[12px]">{connCell(r)}</td>
      case 'lastseen': {
        if ((r.conn ?? 0) > 0) return <td class="px-3 text-ok text-[12px]">Connected</td>
        const t = lastcon[d.id]
        return <td class="px-3 text-ink-dim text-[12px]">{t ? new Date(t).toLocaleString() : '—'}</td>
      }
      case 'amtstate': return <td class="px-3 text-ink-dim text-[12px]">{r.intelamt ? (r.intelamt.state === 2 ? ((r.intelamt.flags & 2) ? 'Admin (ACM)' : 'User') : r.intelamt.state === 1 ? 'Pre-provisioning' : 'None') : '—'}</td>
      case 'agtype': return <td class="px-3 text-ink-dim text-[12px]">{r.agent && r.agent.id != null ? (r.mtype !== 3 ? (AGENTS[r.agent.id] ?? '?') : (AGENTS_NO[r.agent.id] ?? '?')) : '—'}</td>
      case 'agver': return <td class="px-3 text-ink-dim text-[12px]">{r.agent?.ver ? String(r.agent.ver) : '—'}</td>
      case 'desc': return <td class="px-3 text-ink-dim" title={d.desc || ''}>{d.desc || '—'}</td>
      case 'tags': return <td class="px-3 text-ink-dim text-[12px]" title={d.tags || ''}>{d.tags || '—'}</td>
      case 'av': return <td class="px-3 text-center text-[12px]">{wscCell(r.wsc?.antiVirus)}</td>
      case 'wu': return <td class="px-3 text-center text-[12px]">{wscCell(r.wsc?.autoUpdate)}</td>
      case 'fw': return <td class="px-3 text-center text-[12px]">{wscCell(r.wsc?.firewall)}</td>
      case 'bootup': { const b = r.lastbootuptime; return <td class="px-3 text-ink-dim text-[12px]">{b ? new Date(b > 1e11 ? b : b * 1000).toLocaleString() : '—'}</td> }
      case 'idle': { const i = r.idletime; return <td class="px-3 text-ink-dim text-[12px]" title="Updated every 5 minutes">{typeof i === 'number' && i > 0 ? secStr(i) : '—'}</td> }
      case 'amthost': return <td class="px-3 text-ink-dim text-[12px]">{r.intelamt?.host || '—'}</td>
      default: return <td />
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'Escape') { setWins(ws => (ws.length ? ws.slice(0, -1) : ws)); setPowerMenuFor(null); setPendingPower(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!selected || !client) return
    client.request('getsysinfo', { nodeid: selected.id })
    client.request('getnetworkinfo', { nodeid: selected.id })
    client.request('lastconnect', { nodeid: selected.id })
    client.request('events', { nodeid: selected.id })
  }, [selected?.id])

  useEffect(() => {
    if (!client) return
    const merge = (nodeid: string, patchObj: any) =>
      setDetails(ds => ({ ...ds, [nodeid]: { ...(ds[nodeid] || {}), ...patchObj } }))
    const offs = [
      client.on('getsysinfo', (m) => { if (m.nodeid) merge(m.nodeid, { sys: m.sysinfo ?? (m.hardware || m.os ? m : null) }) }),
      client.on('getnetworkinfo', (m) => { if (m.nodeid) merge(m.nodeid, { net: m.netif2 ?? null }) }),
      client.on('lastconnect', (m) => { if (m.nodeid) merge(m.nodeid, { last: { time: m.time, addr: m.addr } }) }),
      client.on('events', (m: any) => { if (m.nodeid) merge(m.nodeid, { events: (m.events ?? []).slice(0, 8) }) }),
    ]
    return () => { offs.forEach(o => o()) }
  }, [client])

  function wakeLan(dev: McDevice) {
    if (!client) return
    const off = client.on('wakedevices', () => { portal.toast('WoL magic packets dispatched'); off() })
    client.send({ action: 'wakedevices', nodeids: [dev.id] })
    portal.toast('Wake-on-LAN sent via LAN peers')
    setTimeout(() => off(), 6000)
  }

  function sendPower(dev: McDevice, actiontype: number) {
    if (!client) return
    const off = client.on('poweraction', (m) => { if (m.responseid === 'power') { portal.toast(m.result === 'ok' ? 'Power command delivered to ' + dev.name : 'Power command failed'); setTimeout(() => portal.toast(''), 4000); off() } })
    client.send({ action: 'poweraction', nodeids: [dev.id], actiontype, responseid: 'power' })
    setPendingPower(null)
  }

  function exportCsv() {
    if (!client || !rows.length) { portal.toast('No devices to export'); return }
    exportCsvFor(rows)
  }
  function exportCsvFor(list: McDevice[]) {
    if (!client) return
    const off = client.on('getDeviceDetails', (m: any) => {
      if (m.type === 'csv' && typeof m.data === 'string') {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([m.data], { type: 'text/csv' }))
        a.download = 'meshcentral-devices.csv'; a.click(); URL.revokeObjectURL(a.href)
        portal.toast('Exported ' + list.length + ' devices'); off()
      }
    })
    client.send({ action: 'getDeviceDetails', nodeids: list.map(r => r.id), tz: 'd', tf: 'd', l: 'en', type: 'csv' })
    setTimeout(() => off(), 10000)
  }

  // Group actions over the checkbox selection — same verbs as single-device, array-carrying.
  function applyBulk() {
    if (!client || selList.length === 0) return
    const nodeids = selList.map(d => d.id)
    const clear = () => { setSel({}); portal.toast('') }
    switch (bulkOp) {
      case 'csv': exportCsvFor(selList); break
      case 'move':        client.send({ action: 'changeDeviceMesh', nodeids, meshid: bulkArg, responseid: 'spa-bulk' })
        portal.toast(`Moving ${nodeids.length} device(s)…`); setBulkArg(''); break
      case 'notify':
        if (!bulkArg.trim()) { portal.toast('Type a message first'); return }
        client.send({ action: 'toast', nodeids, title: 'MeshCentral Next', msg: bulkArg, responseid: 'spa-bulk' })
        portal.toast(`Notifying ${nodeids.length} device(s)`); setBulkArg(''); break
      case 'tags': {
        if (!bulkArg.trim()) { portal.toast('Enter a tag to add'); return }
        for (const d of selList) client.send({ action: 'changedevice', nodeid: d.id, name: d.name, tags: ((d.tags ?? '') ? d.tags + ',' : '') + bulkArg.trim(), desc: d.desc ?? '' })
        portal.toast(`Tagged ${nodeids.length} device(s)`); setBulkArg(''); break
      }
      case 'power':
      default: {
        if (!bulkOp.startsWith('power-')) break
        const t = parseInt(bulkArg || '3')
        const names: Record<number, string> = { 2: 'Powering off', 3: 'Resetting', 4: 'Sleeping', 302: 'Waking (AMT)', 311: 'BIOS booting' }
        client.send({ action: 'poweraction', nodeids, actiontype: t, responseid: 'spa-bulk' })
        portal.toast(`${names[t] ?? 'Power'} — ${nodeids.length} device(s)`); break
      }
      case 'wake':
        client.send({ action: 'wakedevices', nodeids })
        portal.toast(`Wake-on-LAN requested for ${nodeids.length} device(s)`); break
      case 'upload': {
        const files = upFilesRef.current && upFilesRef.current.files
        if (!files || files.length === 0) { portal.toast('Select file(s) to upload'); return }
        if (!upWin && !upLin) { portal.toast('Enter a Windows or Linux target path'); return }
        const fd = new FormData()
        for (let i = 0; i < files.length; i++) fd.append('files', files[i])
        fd.append('nodeIds', nodeids.join(','))
        if (upMkDir) fd.append('createFolder', 'on')
        if (upOver) fd.append('overwriteFiles', 'on')
        if (upWin) fd.append('winpath', upWin)
        if (upLin) fd.append('linuxpath', upLin)
        fetch('/uploadfilebatch.ashx', { method: 'POST', body: fd, credentials: 'include' })
          .then(r => portal.toast(r.ok ? `Uploaded ${files.length} file(s) to ${nodeids.length} device(s)` : `Batch upload failed (${r.status})`))
          .catch(() => portal.toast('Batch upload failed'))
        if (upFilesRef.current) upFilesRef.current.value = ''
        setUpWin(''); setUpLin('')
        break
      }
      case 'uninstall':
        setCdlg({ title: 'Uninstall agent', body: `Uninstall the MeshCentral Next agent from ${nodeids.length} device(s)? This cannot be undone remotely.`, ids: nodeids, kind: 'uninst' })
        return
      case 'delete':
        setCdlg({ title: 'Delete device(s)', body: `Delete ${nodeids.length} device(s) from the server? Online agents will re-register.`, ids: nodeids, kind: 'del' })
        return
    }
    setTimeout(() => { clear() }, 100)
  }

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="flex items-center gap-2 max-w-xl">
        <div class="flex-1 relative">
          <input ref={searchRef} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            placeholder="Search devices, groups, OS, IP…  (⌘K)"
            class="w-full h-[var(--input-h)] pl-3 pr-3 rounded-md bg-raised border border-line text-[13px] placeholder:text-ink-dim focus:outline-none focus:border-accent" />
        </div>
        <button class="h-[var(--input-h)] px-3 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1.5"
          title="Export the listed devices to CSV (server-rendered, legacy getDeviceDetails)" onClick={exportCsv}><Download size={14} /> Export CSV</button>
        <div class="relative">
          <button class="h-[var(--input-h)] px-3 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1.5"
            title="Choose which columns the device table shows" onClick={() => setColMenu(v => !v)}><Columns3 size={14} /> Columns</button>
        </div>
      </div>

      {colMenu && (
        <div class="fixed inset-0 z-20" onClick={() => setColMenu(false)}>
          <div class="absolute left-1/2 top-24 -translate-x-1/2 rounded-card border border-line bg-surface shadow-lg p-4 w-[420px] text-[13px]" onClick={(ev) => ev.stopPropagation()}>
            <div class="font-semibold pb-2">Device View Columns</div>
            <div class="grid grid-cols-2 gap-x-6 gap-y-1.5">
              {COLDEFS.map(c => (
                <label class="flex items-center gap-2 text-ink-dim hover:text-ink cursor-pointer">
                  <input type="checkbox" checked={devCols.includes(c.k)} onChange={() => colsToggle(c.k)} /> {c.label}
                </label>
              ))}
            </div>
            <div class="flex justify-end pt-3">
              <button class="h-7 px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium" onClick={() => setColMenu(false)}>OK</button>
            </div>
          </div>
        </div>
      )}

      {selList.length > 0 && (
        <div class="flex flex-wrap items-center gap-2 rounded-card border border-accent/40 bg-accent/5 px-3 py-2 text-[13px]">
          <b>{selList.length}</b> selected
          <button class="text-accent-hi hover:underline ml-1" onClick={() => setSel(Object.fromEntries(rows.map(d => [d.id, d])))}>Select all</button>
          <button class="text-ink-dim hover:text-ink" onClick={() => setSel({})}>Clear</button>
          <span class="mx-2 border-l border-line h-5" />
          <span class="text-ink-dim">Group action:</span>
          <select class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px] text-ink" value={bulkOp} onChange={(e) => { setBulkOp((e.target as HTMLSelectElement).value); setBulkArg('') }}>
            <option value="power-reset">Power: restart / reset</option>
            <option value="power-off">Power: power off</option>
            <option value="power-sleep">Power: sleep</option>
            <option value="notify">Send notification</option>
            <option value="move">Move to device group</option>
            <option value="tags">Add tag</option>
            <option value="csv">Export device information (CSV)</option>
            <option value="uninstall">Uninstall agent</option>
            <option value="delete">Delete devices</option>
            <option value="wake">Wake-up devices</option>
            <option value="upload">Upload files…</option>
          </select>
          {bulkOp.startsWith('power-')
            ? <button onClick={() => { setBulkArg({ reset: '3', off: '2', sleep: '4' }[bulkOp.slice(6)] ?? '3'); applyBulk() }} class="h-7 px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium">Apply</button>
            : bulkOp === 'move'
              ? <><select class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px]" value={bulkArg} onChange={(e) => setBulkArg((e.target as HTMLSelectElement).value)}>
                  <option value="">(group…)</option>{(props.groups ?? []).map(g => <option value={g.id}>{g.name}</option>)}</select>
                <button disabled={!bulkArg} onClick={applyBulk} class="h-7 px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium">Apply</button></>
              : (bulkOp === 'notify' || bulkOp === 'tags')
                ? <><input value={bulkArg} onInput={(e) => setBulkArg((e.target as HTMLInputElement).value)} placeholder={bulkOp === 'notify' ? 'message shown on devices…' : 'tag to add'}
                    class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] w-52" />
                  <button disabled={!bulkArg.trim()} onClick={applyBulk} class="h-7 px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium">Apply</button></>
                : bulkOp === 'upload'
                ? <><input ref={upFilesRef} type="file" multiple class="h-7 text-[12px] text-ink file:h-7 file:text-[12px]" />
                  <input value={upWin} onInput={(e) => setUpWin((e.target as HTMLInputElement).value)} placeholder="Windows path (e.g. C:\\temp)"
                    class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] w-44" />
                  <input value={upLin} onInput={(e) => setUpLin((e.target as HTMLInputElement).value)} placeholder="Linux path (e.g. /tmp)"
                    class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] w-36" />
                  <label class="flex items-center gap-1 text-[12px] text-ink-dim whitespace-nowrap"><input type="checkbox" checked={upMkDir} onClick={(e) => setUpMkDir((e.target as HTMLInputElement).checked)} />Create folder</label>
                  <label class="flex items-center gap-1 text-[12px] text-ink-dim whitespace-nowrap"><input type="checkbox" checked={upOver} onClick={(e) => setUpOver((e.target as HTMLInputElement).checked)} />Overwrite</label>
                  <button onClick={applyBulk} class="h-7 px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium">Upload</button></>
                : <button onClick={applyBulk} class={`h-7 px-3 rounded-md text-white text-[12px] font-medium ${bulkOp === 'delete' || bulkOp === 'uninstall' ? 'bg-bad' : 'bg-accent hover:bg-accent-hi'}`}>Apply</button>}
        </div>
      )}

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead>
            <tr class="text-ink-dim text-left border-b border-line">
              <th class="pl-3 w-8 h-[var(--row-h)]"><input type="checkbox" aria-label="Select all"
                checked={selList.length > 0 && selList.length === rows.length}
                onClick={(e: any) => { e.stopPropagation(); setSel(e.target.checked ? Object.fromEntries(rows.map(d => [d.id, d])) : {}) }} /></th>
              <SortHeader u={su} col="name" label="Device" cls="h-[var(--row-h)]" />
              {visibleCols().map(c => c.sortable
                ? <SortHeader key={c.k} u={su} col={c.k} label={c.label} />
                : <th key={c.k} class="px-3 font-medium h-[var(--row-h)] whitespace-nowrap">{c.label}</th>)}
              <th class="px-3 font-medium h-[var(--row-h)] w-8"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colspan={3 + visibleCols().length} class="px-3 text-center text-ink-dim py-8">No devices match.</td></tr>}
            {rows.map(d => (
              <tr key={d.id} onClick={() => setSelected(d)}
                class={`h-[var(--row-h)] border-b border-line/50 last:border-0 cursor-pointer ${selected?.id === d.id ? 'bg-hover' : 'hover:bg-hover'} transition-colors`}>
                <td class="pl-3 w-8" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={!!sel[d.id]} onChange={(e: any) => setSel(s0 => { const n = { ...s0 }; if (e.target.checked) n[d.id] = d; else delete n[d.id]; return n })} />
                </td>
                <td class="px-3">
                  <span class="flex items-center gap-2.5">
                    <span class={`w-2 h-2 rounded-full shrink-0 ${d.online ? 'bg-ok' : 'bg-bad'}`} />
                    <span class="flex items-center gap-2"><span class="text-ink-dim">{(() => { const I = iconFor(d); return <I size={16} /> })()}</span><span class="font-medium">{d.name}</span>{d.amt ? <span class={"text-[9px] px-1 py-px rounded border font-medium " + (d.amt === 2 ? 'text-accent-hi border-accent/40' : 'text-warn border-warn/40')} title={d.amt === 2 ? 'Intel AMT: activated' : 'Intel AMT: pre-provisioning'}>AMT</span> : null}</span>
                  </span>
                </td>
                {visibleCols().map(c => <Fragment key={c.k}>{colCell(d, c.k)}</Fragment>)}
                <td class="px-3 text-ink-dim"><ChevronRight size={15} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
          <DetailPane dev={selected} detail={details[selected.id]} client={client!} toast={portal.toast} groups={props.groups}
            selfId={portal.selfId} onTool={openWin}
            onPower={(x: McDevice, pos: { x: number; y: number }) => { powerMenuPosRef.current = pos; setPowerMenuFor(x) }} />
        </div>
      )}

      {powerMenuFor && (
        <div class="fixed inset-0 z-20" onClick={() => setPowerMenuFor(null)}>
          <div ref={(el: any) => { if (el) { el.style.left = powerMenuPosRef.current.x + 'px'; el.style.top = powerMenuPosRef.current.y + 'px' } }}
            class="absolute rounded-card border border-line bg-surface shadow-lg py-1 text-[13px] min-w-[11rem]" onClick={(ev) => ev.stopPropagation()}>
            <div class="px-3 py-1.5 text-[11px] uppercase tracking-wide text-ink-dim">Actions</div>
            <PowerItem label="Sleep" icon={MoonStar} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 4, label: 'sleep' }); setPowerMenuFor(null) }} />
            <PowerItem label="Restart / Reset" icon={RotateCcw} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 3, label: 'reset' }); setPowerMenuFor(null) }} />
            <PowerItem label="Power off" icon={OctagonX} danger onClick={() => { setPendingPower({ dev: powerMenuFor, type: 2, label: 'power off' }); setPowerMenuFor(null) }} />
            {powerMenuFor.amt === 2 && <>
              <div class="mx-3 my-1 border-t border-line/50" />
              <div class="px-3 py-1.5 text-[11px] uppercase tracking-wide text-ink-dim">Intel AMT</div>
              <PowerItem label="Wake (AMT)" icon={Power} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 302, label: 'wake (AMT)' }); setPowerMenuFor(null) }} />
              <PowerItem label="Boot to BIOS (AMT)" icon={RotateCcw} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 311, label: 'boot to BIOS' }); setPowerMenuFor(null) }} />
            </>}
            {!powerMenuFor.online && <PowerItem label="Wake (Wake-on-LAN)" icon={Power} onClick={() => { wakeLan(powerMenuFor); setPowerMenuFor(null) }} />}
          </div>
        </div>
      )}

      {pendingPower && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setPendingPower(null)}>
          <div class="rounded-card border border-line bg-surface p-5 max-w-sm grid gap-3" onClick={(ev) => ev.stopPropagation()}>
            <div class="flex items-center gap-2 font-semibold text-[14px]"><Power size={16} class="text-warn" /> Confirm {pendingPower.label}</div>
            <p class="text-[13px] text-ink-dim leading-relaxed">
              Send <b class="text-ink">{pendingPower.label}</b> to <b class="text-ink">{pendingPower.dev.name}</b>?
              {!pendingPower.dev.online && ' This device is offline — the command may be dropped.'}
            </p>
            <div class="flex justify-end gap-2">
              <button onClick={() => setPendingPower(null)} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button onClick={() => sendPower(pendingPower.dev, pendingPower.type)}
                class={`h-[var(--input-h)] px-3 rounded-md text-[13px] font-medium text-white ${pendingPower.type === 2 ? 'bg-bad hover:opacity-90' : 'bg-accent hover:bg-accent-hi'}`}>{pendingPower.label}</button>
            </div>
          </div>
        </div>
      )}

      {cdlg && (
        <ConfirmCard title={cdlg.title} body={cdlg.body} danger={cdlg.kind === 'del'} yesLabel={cdlg.kind === 'del' ? 'Delete' : 'Uninstall'}
          onNo={() => setCdlg(null)}
          onYes={() => {
            if (cdlg.kind === 'del') { client?.send({ action: 'removedevices', nodeids: cdlg.ids }); portal.toast(`Removed ${cdlg.ids.length} device(s)`); setSel({}) }
            else { client?.send({ action: 'uninstallagent', nodeids: cdlg.ids }); portal.toast(`Agent uninstall sent to ${cdlg.ids.length} device(s)`) }
            setCdlg(null)
          }} />
      )}

      {wins.map(w => (
        <ToolWin key={w.wid} w={w} portal={portal} onClose={() => closeWin(w.wid)} />
      ))}
    </div>
  )
}

function ToolWin({ w, portal, onClose }: { w: Win; portal: Portal; onClose: () => void }) {
  const { client } = portal
  switch (w.kind) {
    case 'desktop': return <DesktopWindow dev={w.dev} wid={w.wid} portal={portal} onClose={onClose} />
    case 'terminal': return <TerminalWindow dev={w.dev} portal={portal} onClose={onClose} />
    case 'files': return <FileWindow dev={w.dev} portal={portal} onClose={onClose} />
    case 'registry': return client && <RegistryPanel client={client} dev={{ id: w.dev.id, name: w.dev.name, agentId: w.dev.agentId, os: w.dev.os }} toast={portal.toast} onClose={onClose} />
    case 'services': return client && <ServicesPanel client={client} nodeid={w.dev.id} toast={portal.toast} onClose={onClose} />
    case 'console': return client && <ConsolePanel client={client} nodeid={w.dev.id} toast={portal.toast} onClose={onClose} />
    case 'software': return client && <SoftwarePanel client={client} dev={{ id: w.dev.id, name: w.dev.name }} toast={portal.toast} onClose={onClose} />
    case 'sessions': return <SessionsPanel client={client} nodeid={w.dev.id} name={w.dev.name} onClose={onClose} />
    case 'amt': return client && <AmtConsole client={client} devname={w.dev.name} nodeid={w.dev.id} amtflags={w.dev.amtflags} toast={portal.toast} onClose={onClose} />
    default: return null
  }
}

function DesktopWindow(props: { dev: McDevice; wid: number; portal: Portal; onClose: () => void }) {
  const { client, toast } = props.portal
  const cid = 'mc-desktop-canvas-' + props.wid
  const m = useRef<any>(null)
  const [locked, setLocked] = useState<boolean | null>(null)
  const [displays, setDisplays] = useState<{ sel: number; list: Record<number, string> } | null>(null)

  useEffect(() => {
    if (!client) return
    let stop: (() => void) | null = null
    let cancelled = false
    const id = window.setTimeout(() => {
      openAgentDesktop(client, props.dev.id, cid)
        .then(r => {
          if (cancelled) r.stop(); else {
            stop = r.stop; m.current = r.m
            r.m.onRemoteInputLockChanged = (_: any, l: boolean) => setLocked(l)
            r.m.SendRemoteInputLock(2)
            r.m.onDisplayinfo = (_x: any, list: any, sel: number) => setDisplays({ sel, list })
            try { r.m.GetDisplayNumbers() } catch { }
            setTimeout(() => { if (!cancelled) { try { r.m.GetDisplayNumbers() } catch { } } }, 5000)
          }
        })
        .catch(() => toast('Desktop session failed'))
    }, 150)
    // NOTE: no Esc-to-close here on purpose — Escape is a heavily used remote key.
    return () => { cancelled = true; clearTimeout(id); m.current = null; try { stop?.() } catch { /* closed */ } }
  }, [props.dev.id])

  return (
    <FloatingWindow name={props.dev.name} tool="agent remote desktop" icon={MonitorPlay} onClose={props.onClose}
      width="49vw" height="52vh"
      noMenu
      header={<>
        <button class="h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1"
          title="Send Ctrl-Alt-Del to the remote machine"
          onClick={() => { try { m.current && m.current.sendcad() } catch { /* tunnel closing */ } }}><Keyboard size={13} /> Ctrl-Alt-Del</button>
        <button class="h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1"
          title="Lock/unlock the remote user's keyboard and mouse"
          onClick={() => { const mm = m.current; if (mm) mm.SendRemoteInputLock(locked ? 0 : 1) }}>
          {locked ? <><LockIcon size={13} /> Input locked</> : <><Unlock size={13} /> Input live</>}</button>
        {displays && Object.keys(displays.list).length > 0 && (
          <select title="Remote display / session" class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px]"
            value={displays.sel} onFocus={() => { try { m.current && m.current.GetDisplayNumbers() } catch { } }}
            onInput={(e: any) => { const mm = m.current; if (!mm) return; const v = +e.target.value
              try { mm.SetDisplay(v); setDisplays(d => d && { sel: v, list: d.list }) } catch { } }}>
            {Object.entries(displays.list).map(([d, label]) => <option key={d} value={d}>{String(label)}</option>)}
          </select>
        )}
      </>}>
      <div class="flex-1 min-h-0 flex items-center justify-center bg-black">
        <canvas id={cid} width={1280} height={800} style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%', cursor: 'crosshair' }} tabIndex={0} />
      </div>
    </FloatingWindow>
  )
}

function TerminalWindow(props: { dev: McDevice; portal: Portal; onClose: () => void }) {
  const { client, toast } = props.portal
  const holder = useRef<HTMLDivElement | null>(null)
  const handle = useRef<TerminalHandle | null>(null)
  useEffect(() => {
    if (!client || !holder.current) return
    const announce = (nid: string, rurl: string) => client.send({ action: 'msg', type: 'tunnel', nodeid: nid, value: rurl, usage: 1 })
    handle.current = openAgentTerminal(holder.current, {
      nodeid: props.dev.id, protocol: protocolForDevice(props.dev.agentId),
      getAuthCookies: (cb) => {
        const off = client.on('authcookie', (mm) => { cb(mm.cookie, mm.rcookie); off() })
        setTimeout(() => off(), 8000)
        client.send({ action: 'authcookie', nodeid: props.dev.id })
      }
    }, announce, (s) => { if (s.startsWith('closed') || s === 'error') toast('Terminal session ended') })
    return () => { handle.current?.dispose(); handle.current = null }
  }, [props.dev.id])
  return (
    <FloatingWindow name={props.dev.name} tool="agent terminal" icon={Terminal} onClose={props.onClose} width="64vw" height="62vh">
      <div ref={holder} class="flex-1 min-h-0" />
    </FloatingWindow>
  )
}

function FileWindow(props: { dev: McDevice; portal: Portal; onClose: () => void }) {
  const { client, toast } = props.portal
  const win = isWindows(props.dev)
  const SEP = win ? '\\' : '/'
  const [fileList, setFileList] = useState<FileEntry[] | null>(null)
  const [filePath, setFilePath] = useState<string[]>([])           // path segments; [] = server root
  const [addr, setAddr] = useState('')                             // address bar text
  const [fileBusy, setFileBusy] = useState<string | null>(null)
  const [clip, setClip] = useState<null | { op: 'cut' | 'copy', dir: string[], names: string[] }>(null)
  const [fsel, setFsel] = useState<Record<string, FileEntry>>({})
  const [fw, setFw] = useState<Record<string, number>>({ name: 320, date: 150, type: 110, size: 90 }) // T-d column widths (px), user-resizable
  const fselRef = useRef<Record<string, FileEntry>>({})
  fselRef.current = fsel
  const [menu, setMenu] = useState<null | { x: number, y: number, f: FileEntry | null }>(null)
  const sess = useRef<any>(null)
  const winJoin = (segs: string[]) => { const d = /^[A-Za-z]:\\?$/.test(segs[0]) ? segs[0].slice(0, 2) + '\\' : segs[0]; return d + segs.slice(1).filter(x => x !== '' && x !== '.').map(x => x.replace(/^\\+|\\+$/g, '')).join('\\') }
  const dispPath = (segs: string[]) => segs.length === 0 ? (win ? '' : '/') : (win ? winJoin(segs) : segs.join(SEP))
  const wirePath = (segs: string[]) => segs.length === 0 ? (win ? '' : '/') : (win ? winJoin(segs) : '/' + segs.filter(Boolean).join('/'))
  function parsePath(txt: string): string[] | null {
    const t = txt.trim()
    if (t === '' || t === '/') return []
    if (win) {
      if (/^[A-Za-z]:[\\/]*$/.test(t)) return [t.slice(0, 2)]
      const parts = t.split(/[\\/]+/).filter(x => x !== '')
      if (parts.length === 0) return null
      if (!/^[A-Za-z]:$/.test(parts[0])) { toast('Windows paths need a drive letter (C:\\...)'); return null }
      return parts
    }
    return ['', ...t.split('/').filter(x => x !== '')]
  }
  useEffect(() => {
    if (!client) return
    const s = openFileSession(client, props.dev.id)
    sess.current = s
    setFileList(null); setFilePath([]); setAddr(dispPath([])); setClip(null)
    s.ready().then(async () => { const r = await s.ls(win ? '' : '/'); setFileList(r.files || []) }).catch(() => toast('File session failed'))
    return () => { s.close(); sess.current = null }
  }, [props.dev.id])
  async function navFiles(path: string[]) {
    if (!sess.current) return
    setFileBusy('listing'); setMenu(null); setFsel({})
    try {
      const r = await sess.current.ls(wirePath(path))
      setFileList(r.files || []); setFilePath(path); setAddr(dispPath(path))
    } catch { toast('Cannot open folder') }
    setFileBusy(null)
  }
  function fullOf(f: FileEntry) { return [...filePath, f.n] }
  async function downloadFile(f: FileEntry, quiet?: boolean) {
    if (!sess.current) return null
    setFileBusy('download ' + f.n)
    try {
      const blob = await sess.current.download(wirePath(fullOf(f)), (got: number, total: number) => { if (total) setFileBusy(`download ${f.n} (${Math.round(got * 100 / total)}%)`) })
      if (!quiet) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast('Downloaded ' + f.n) }
      setFileBusy(null); return blob
    } catch { setFileBusy(null); if (!quiet) toast('Download failed'); return null }
  }
  async function deleteFile(f: FileEntry) {
    if (!sess.current) return
    try { await sess.current.rm(wirePath(filePath.length ? filePath : ['']), f.n); navFiles(filePath); toast('Deleted ' + f.n) } catch { toast('Delete failed') }
  }
  async function uploadBlob(name: string, blob: Blob) {
    if (!sess.current) return false
    setFileBusy('upload ' + name)
    try { const ok = await sess.current.upload(wirePath(filePath.length ? filePath : (win ? [] : ['/'])), name, blob, (got: number, total: number) => { if (total) setFileBusy(`upload ${name} (${Math.round(got * 100 / total)}%)`) }); setFileBusy(null); return ok } catch { setFileBusy(null); return false }
  }
  async function doPaste(dir?: string[]) {
    if (!clip || !sess.current) return
    setMenu(null)
    const target = dir || filePath
    const sameDir = clip.dir.join('|') === target.join('|')
    try {
      if (clip.op === 'cut' && sameDir) { toast('Nothing to move (same folder)'); setClip(null); return }
      await sess.current.copy(wirePath(clip.dir), wirePath(target), clip.names)
      if (clip.op === 'cut') { for (const nm of clip.names) { try { await sess.current.rm(wirePath(clip.dir), nm) } catch { } } }
      toast((clip.op === 'cut' ? 'Moved ' : 'Copied ') + clip.names.length + ' item(s)' + (dir ? ' into ' + dir[dir.length - 1] : ''))
    } catch { toast('Paste failed') }
    setClip(null); navFiles(filePath)
  }
  async function downloadFileAt(dir: string[], name: string, quiet: boolean) {
    if (!sess.current) return null
    try { return await sess.current.download(wirePath([...dir, name]), null) } catch { return null }
  }
  async function newFolder() {
    if (!sess.current) return
    const nm = window.prompt('New folder name in ' + (dispPath(filePath) || '/'))
    if (!nm) return
    try { await sess.current.mkdir(wirePath([...filePath, nm])); navFiles(filePath); toast('Created ' + nm) } catch { toast('Create failed') }
  }
  async function renameFile(f: FileEntry) {
    if (!sess.current) return
    const nm = window.prompt('Rename ' + f.n, f.n)
    if (!nm || nm === f.n) return
    try { await sess.current.rename(wirePath(filePath.length ? filePath : ['']), f.n, nm); navFiles(filePath); toast('Renamed') } catch { toast('Rename failed') }
  }
  function fType(f: FileEntry) { if (f.d) return 'Folder'; const m = /\.([A-Za-z0-9]{1,6})$/.exec(f.n); return m ? m[1].toUpperCase() + ' file' : 'File' }
  function fDate(f: FileEntry) { if (!f.t) return ''; const d = new Date(f.t); if (isNaN(d as any)) return f.t; const p2 = (x: number) => String(x).padStart(2, '0'); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) }
  const fSorted = useSort(fileList || [], { name: (f: FileEntry) => f.n.toLowerCase(), date: (f: FileEntry) => f.t || '', type: (f: FileEntry) => fType(f), size: (f: FileEntry) => f.s == null ? -1 : f.s }, 'name')
  function selNames(prefer?: FileEntry | null): string[] { const cur = fselRef.current; const ks = Object.keys(cur); if (ks.length) return ks; return prefer ? [prefer.n] : [] }
  function setClipNames(op: 'cut' | 'copy', prefer?: FileEntry | null) { const names = selNames(prefer); if (!names.length) return; setClip({ op, dir: filePath.slice(), names }) }
  async function toolbarDownload() {
    const picks = Object.values(fselRef.current).filter(f => !f.d)
    if (!picks.length) { toast('Select file(s) to download'); return }
    const blobs: { name: string; blob: Blob }[] = []
    for (let i = 0; i < picks.length; i++) {
      setFileBusy('download ' + picks[i].n + ' (' + (i + 1) + '/' + picks.length + ')')
      const b = await downloadFileAt(filePath, picks[i].n, true)
      if (b != null) blobs.push({ name: picks[i].n, blob: b })
    }
    if (!blobs.length) { setFileBusy(null); toast('Download failed'); return }
    setFileBusy('zipping')
    try {
      const zip = blobs.length === 1 ? blobs[0].blob : await (await import('../files')).makeZip(blobs)
      const a2 = document.createElement('a'); a2.href = URL.createObjectURL(zip)
      a2.download = blobs.length === 1 ? blobs[0].name : 'files-' + filePath[filePath.length - 1] + '.zip'
      a2.click(); setTimeout(() => URL.revokeObjectURL(a2.href), 30000)
    } catch { toast('Zip failed') }
    setFileBusy(null)
  }
  async function deleteSelected() {
    const picks = Object.values(fsel); if (!picks.length || !sess.current) return
    if (!window.confirm('Delete ' + picks.length + ' item(s) permanently?')) return
    const dir = wirePath(filePath.length ? filePath : (win ? [] : ['/']))
    let ok = 0
    for (const f of picks) { try { await sess.current.rm(dir, f.n); ok++ } catch { } }
    toast(ok ? 'Deleted ' + ok + ' item(s)' : 'Delete failed'); setFsel({}); navFiles(filePath)
  }
  function openMenu(e: any, f: FileEntry | null) {
    e.preventDefault(); e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, f })
  }
  return (
    <FloatingWindow name={props.dev.name} tool="File Explorer" icon={Files} onClose={props.onClose} width="49vw" height="52vh"
      noMenu
      header={<>{fileBusy && <span class="text-accent-hi text-[12px]">{fileBusy}</span>}{clip && <span class="text-[11px] text-ink-dim ml-2">{clip.op === 'cut' ? '✂' : '⧉'} {clip.names.length} item(s)</span>}</>}>
      <div class="flex items-center gap-1.5 px-2 py-1.5 border-b border-line text-[12px] shrink-0" onContextMenu={(e: any) => e.preventDefault()}>
        <button class="h-7 px-2 rounded-md border border-line hover:bg-hover flex items-center gap-1.5 text-[12px]" title="Parent folder" onClick={() => { if (filePath.length > (win ? 0 : 2)) navFiles(filePath.slice(0, -1)) }}><ArrowUp size={13} /> Parent</button>
        <button class="h-7 px-2 rounded-md border border-line hover:bg-hover flex items-center gap-1.5 text-[12px]" title="Home" onClick={() => navFiles([])}><Home size={13} /> Home</button>
        <button class="h-7 px-2 rounded-md border border-line hover:bg-hover flex items-center gap-1.5 text-[12px]" title="Refresh" onClick={() => navFiles(filePath)}><RefreshCw size={13} /> Refresh</button>
        <span class="mx-0.5 h-5 w-px bg-line/70" />
        <button classList={'h-7 px-2 rounded-md border flex items-center gap-1.5 ' + (Object.keys(fsel).length ? 'border-line hover:bg-hover' : 'border-line/40 text-ink-dim/50')} disabled={!Object.keys(fsel).length} title="Cut (move) the selection" onClick={() => { setClipNames('cut') }}><Scissors size={13} />Cut</button>
        <button classList={'h-7 px-2 rounded-md border flex items-center gap-1.5 ' + (Object.keys(fsel).length ? 'border-line hover:bg-hover' : 'border-line/40 text-ink-dim/50')} disabled={!Object.keys(fsel).length} title="Copy the selection" onClick={() => { setClipNames('copy') }}><CopyIcon size={13} />Copy</button>
        <button classList={'h-7 px-2 rounded-md border flex items-center gap-1.5 ' + (clip ? 'border-line hover:bg-hover' : 'border-line/40 text-ink-dim/50')} disabled={!clip} title="Paste into this folder" onClick={() => { doPaste() }}><ClipboardPaste size={13} />Paste</button>
        <span class="mx-0.5 h-5 w-px bg-line/70" />
        <input class="flex-1 h-7 px-2 rounded-md bg-raised border border-line text-[12px] font-mono focus:outline-none focus:border-accent"
          value={addr} onInput={(e: any) => setAddr(e.target.value)}
          onKeyDown={(e: any) => { if (e.key === 'Enter') { const pr = parsePath(addr); if (pr != null) navFiles(pr) } }}
          placeholder={win ? 'C:\\ folder\\path' : '/folder/path'} />
        <button class="px-2 py-0.5 rounded border border-line hover:bg-hover" onClick={() => { const pr = parsePath(addr); if (pr != null) navFiles(pr) }}>Go</button>
        <button class="px-2 py-0.5 rounded border border-line hover:bg-hover" onClick={newFolder}>+ Folder</button>
        <span class="mx-0.5 h-5 w-px bg-line/70" />
        <button classList={'h-7 px-2 rounded-md border flex items-center gap-1.5 ' + (Object.keys(fsel).length ? 'border-line hover:bg-hover' : 'border-line/40 text-ink-dim/50')} disabled={!Object.keys(fsel).length} title="Download selection (zipped when multiple)" onClick={toolbarDownload}><DownloadIcon size={13} />Download</button>
        <span class="mx-0.5 h-5 w-px bg-line/70" />
        <button classList={'h-7 px-2 rounded-md border flex items-center gap-1.5 ' + (Object.keys(fsel).length ? 'border-bad/40 text-bad hover:bg-bad/10' : 'border-line/40 text-ink-dim/50')} disabled={!Object.keys(fsel).length} title="Delete the selection" onClick={deleteSelected}><Trash2 size={13} />Delete</button>
        <span classList={'text-[11px] text-ink-dim ml-1 ' + (Object.keys(fsel).length ? '' : 'invisible')}>{Object.keys(fsel).length} selected</span>
      </div>
      <div class="flex-1 overflow-auto" onContextMenu={(e: any) => openMenu(e, null)} onMouseDown={() => setMenu(null)}>
        {!fileList && <div class="p-4 text-ink-dim text-[13px]">Opening file session…</div>}
        {fileList && fileList.length > 0 && (
          <table class="w-full table-fixed text-[13px]">
            <thead>
              <tr class="text-left text-[12px] text-ink-dim border-b border-line sticky top-0 bg-surface">
                <SortHeader u={fSorted as any} col="name" label="Name" cls="px-3 py-1.5 truncate" width={fw.name} onWidth={n => setFw(w => ({ ...w, name: n }))} />
                <SortHeader u={fSorted as any} col="date" label="Date Modified" cls="px-3 py-1.5" width={fw.date} onWidth={n => setFw(w => ({ ...w, date: n }))} />
                <SortHeader u={fSorted as any} col="type" label="Type" cls="px-3 py-1.5" width={fw.type} onWidth={n => setFw(w => ({ ...w, type: n }))} />
                <SortHeader u={fSorted as any} col="size" label="Size" cls="px-3 py-1.5 text-right" width={fw.size} onWidth={n => setFw(w => ({ ...w, size: n }))} />
                <th class="px-3 py-1.5 w-8 text-right"><input type="checkbox" checked={fileList.length > 0 && Object.keys(fsel).length === fileList.length}
                  onClick={(e: any) => { e.stopPropagation(); setFsel(e.target.checked ? Object.fromEntries(fileList.map(f => [f.n, f])) : {}) }} /></th>
              </tr>
            </thead>
            <tbody>
              {fSorted.sorted.map(f => (
                <tr class={'border-b border-line/50 last:border-0 hover:bg-hover ' + (fsel[f.n] ? 'bg-hover/60' : '')} onContextMenu={(e: any) => openMenu(e, f)}>
                  <td class="px-3 py-1.5 cursor-pointer" onClick={() => { if (f.d) navFiles(fullOf(f)); else setFsel(c => { const n = { ...c }; if (n[f.n]) delete n[f.n]; else n[f.n] = f; return n }) }} onDoubleClick={() => !f.d && downloadFile(f)}>
                    <span class="flex items-center gap-2 min-w-0">{/^[A-Za-z]:\\?$/.test(f.n) ? <HardDrive size={14} class="text-accent-hi shrink-0" /> : f.d ? <Folder size={14} class="text-accent-hi shrink-0" /> : <File size={14} class="text-ink-dim shrink-0" />}<span class={f.d ? 'font-medium' : ''} style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{f.n}</span></span>
                  </td>
                  <td class="px-3 py-1.5 text-ink-dim tabular-nums whitespace-nowrap">{fDate(f)}</td>
                  <td class="px-3 py-1.5 text-ink-dim">{fType(f)}</td>
                  <td class="px-3 py-1.5 text-right text-ink-dim tabular-nums">{f.s != null ? fmtSize(f.s) : ''}</td>
                  <td class="px-3 py-1.5 text-right"><input type="checkbox" checked={!!fsel[f.n]} onClick={(e: any) => { e.stopPropagation(); setFsel(c => { const n = { ...c }; if (n[f.n]) delete n[f.n]; else n[f.n] = f; return n }) }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {menu && createPortal((
        <div class="fixed z-50 min-w-[11rem] rounded-md border border-line bg-surface shadow-lg py-1 text-[12.5px]"
          style={{ left: Math.min(menu.x, window.innerWidth - 200), top: Math.min(menu.y, window.innerHeight - 260), zIndex: 9999 }}
          onMouseDown={(e: any) => e.stopPropagation()} onContextMenu={(e: any) => e.preventDefault()}>
          {menu.f == null && <>
            <Mi label="New folder" onClick={() => { setMenu(null); newFolder() }} />
            {clip && <Mi label={'Paste' + (clip.op === 'cut' ? ' (move)' : '') + ' ' + clip.names.length + ' item(s)'} onClick={() => doPaste()} />}
            <Mi label="Refresh" onClick={() => { setMenu(null); navFiles(filePath) }} />
          </>}
          {menu.f != null && <>
            {menu.f.d && <Mi label="Open" onClick={() => { const f = menu.f!; setMenu(null); navFiles([...filePath, f.n]) }} />}
            {!menu.f.d && <Mi label="Download" onClick={() => { setMenu(null); toolbarDownload() }} />}
            <Mi label="Copy" onClick={() => { setClipNames('copy', menu.f); setMenu(null) }} />
            <Mi label="Cut" onClick={() => { setClipNames('cut', menu.f); setMenu(null) }} />
            {clip && menu.f && menu.f.d && <Mi label={'Paste into ' + menu.f.n} onClick={() => { const dir = [...filePath, menu.f!.n]; setMenu(null); doPaste(dir) }} />}
            {clip && menu.f && !menu.f.d && <Mi label={'Paste' + (clip.op === 'cut' ? ' (move)' : '') + ' ' + clip.names.length + ' item(s) here'} onClick={() => { setMenu(null); doPaste() }} />}
            <Mi label="Rename…" onClick={() => { const f = menu.f!; setMenu(null); renameFile(f) }} />
            <div class="mx-2 my-1 border-t border-line/50" />
            <Mi label="Delete" danger onClick={() => { const f = menu.f!; setMenu(null); deleteFile(f) }} />
          </>}
        </div>
      ), document.body)}
    </FloatingWindow>
  )
}

function Mi(props: { label: string; onClick: () => void; danger?: boolean }) {
  return <button onClick={props.onClick} class={`w-full text-left px-3 py-1.5 hover:bg-hover ${props.danger ? 'text-bad' : ''}`}>{props.label}</button>
}

function PowerItem(props: { label: string; icon: any; danger?: boolean; onClick: () => void }) {
  const I = props.icon
  return <button onClick={props.onClick} class={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left hover:bg-hover ${props.danger ? 'text-bad' : ''}`}><I size={14} /> {props.label}</button>
}

function fmtTime(t?: number) { return t ? new Date(t).toLocaleString() : '—' }

function DetailPane(props: {
  dev: McDevice; detail?: any; client: McClient; toast: (s: string) => void; groups?: { id: string; name: string }[]; selfId?: string
  onTool: (kind: string, dev: McDevice) => void
  onPower: (dev: McDevice, pos: { x: number; y: number }) => void
}) {
  const { dev, detail, client, toast } = props
  const [tl, setTl] = useState<number[] | null>(null)
  useEffect(() => {
    setTl(null)
    const off = client.on('powertimeline', (m: any) => {
      if (m.nodeid === dev.id && Array.isArray(m.timeline)) {
        const start = m.timeline[1] ?? 0
        let t = start, cur = m.timeline[2] ?? 0
        const buckets = new Array(96).fill(0)
        const now = Date.now() / 1000
        for (const ev of m.timeline.slice(3)) {
          if (!Array.isArray(ev)) continue
          t += ev[0]
          cur = ev[1]
          const idx = Math.floor((96 * (t - (now - 86400))) / 86400)
          if (idx >= 0 && idx < 96) { for (let i = idx; i < 96; i++) buckets[i] = cur }
        }
        if (cur && now - t < 86400) { const idx = Math.floor((96 * (t - (now - 86400))) / 86400); for (let i = Math.max(0, idx); i < 96; i++) buckets[i] = cur }
        setTl(buckets)
        off()
      }
    })
    client.send({ action: 'powertimeline', nodeid: dev.id })
    setTimeout(() => off(), 8000)
    return off
  }, [dev.id])
  const [shares, setShares] = useState<any[] | null>(null)
  const [notes, setNotes] = useState('')
  const [editing, setEditing] = useState(false)
  const [eName, setEName] = useState(dev.name)
  const [eTags, setETags] = useState(dev.tags ?? '')
  const [eDesc, setEDesc] = useState(dev.desc ?? '')
  const [eConsent, setEConsent] = useState<number>(dev.consent ?? 0)
  const [lastSeen, setLastSeen] = useState<string | null>(null)
  useEffect(() => {
    setEditing(false); setEName(dev.name); setETags(dev.tags ?? ''); setEDesc(dev.desc ?? ''); setLastSeen(null)
    if (!client) return
    const off = client.on('lastconnect', (m: any) => {
      if (m.nodeid === dev.id) { if (!m.noinfo && m.time) setLastSeen(new Date(m.time).toLocaleString() + (m.addr ? ' · ' + m.addr : '')); off() }
    })
    client.send({ action: 'lastconnect', nodeid: dev.id })
    setTimeout(() => off(), 8000)
    return off
  }, [dev.id])
  function saveEdit() {
    const off = client.on('changedevice', (m: any) => { if (m.responseid === 'spa-edit') { toast(m.result === 'ok' ? 'Device updated' : 'Update failed: ' + (m.result ?? '')); off() } })
    client.send({ action: 'changedevice', nodeid: dev.id, name: eName, tags: eTags, desc: eDesc, consent: eConsent, responseid: 'spa-edit' })
    setTimeout(() => off(), 8000)
    setEditing(false)
  }
  function saveNotes() {
    if (!client) return
    const off = client.on('setNotes', (m: any) => { if (m.responseid === 'spa-notes') { if (m.result !== 'ok') toast('Notes save failed: ' + m.result); off() } })
    client.send({ action: 'setNotes', id: dev.id, notes, responseid: 'spa-notes' })
    setTimeout(() => off(), 8000)
  }
  const [mEvent, setMEvent] = useState('')
  function logManualEvent() {
    if (!client || !mEvent.trim()) return
    let acked = false
    const off = client.on('setDeviceEvent', (m: any) => { if (m.responseid === 'spa-ev') { acked = true; toast(m.result === 'ok' ? 'Event logged' : 'Event failed: ' + (m.result ?? '')); off() } })
    client.send({ action: 'setDeviceEvent', nodeid: dev.id, msg: encodeURIComponent(mEvent), responseid: 'spa-ev' })
    setTimeout(() => { if (!acked) toast('Event logged'); off() }, 1500)
    setMEvent('')
  }
  function requestChat() {
    if (!client) return
    client.send({ action: 'meshmessenger', nodeid: dev.id })
    const u = '/messenger?id=meshmessenger/' + (dev.id || '') + '/' + (props.selfId || '') + '&title=' + encodeURIComponent(dev.name)
    try { window.open(u, 'meshmessenger:' + dev.id, 'width=560,height=620') } catch { toast('Popup blocked — allow popups to chat') }
  }
  function delDevice() {
    const off = client.on('removedevices', () => { toast('Device removed'); off() })
    client.send({ action: 'removedevices', nodeids: [dev.id] })
    setTimeout(() => off(), 6000)
  }
  const [gName, setGName] = useState('')
  const [gMins, setGMins] = useState(60)
  const [gProto, setGProto] = useState<number>(2)
  function toggleProto(bit: number) { setGProto(p => (p & bit) ? p & ~bit : p | bit) }
  useEffect(() => {
    if (!client) return
    const off = client.on('deviceShares', (m: any) => { if (m.nodeid === dev.id) setShares(m.deviceShares ?? []) })
    const offN = client.on('getNotes', (m: any) => { if (m.id === dev.id && typeof m.notes === 'string') setNotes(m.notes) })
    client.send({ action: 'deviceShares', nodeid: dev.id })
    client.send({ action: 'getNotes', id: dev.id })
    return () => { off(); offN() }
  }, [client, dev.id])
  function createShare() {
    if (!gName.trim() || gProto === 0) return
    const off = client.on('createDeviceShareLink', (m: any) => {
      if (m.responseid === 'spa-share') {
        if (m.result === 'ok' || m.url) { toast('Share link created'); client.send({ action: 'deviceShares', nodeid: dev.id }) }
        else toast('Share failed: ' + (m.result ?? ''))
        off()
      }
    })
    client.send({ action: 'createDeviceShareLink', nodeid: dev.id, guestname: gName.trim(), expire: gMins, p: gProto, consent: 0, responseid: 'spa-share' })
    setTimeout(() => off(), 8000)
  }
  function deleteShare(publicid: string) {
    let done = false
    const done2 = (m: any) => {
      if (done) return
      if (m.responseid && m.responseid !== 'spa-share') return
      done = true; off()
      toast(m.result === undefined || m.result === 'ok' ? 'Share revoked' : 'Revoke: ' + m.result)
      client.send({ action: 'deviceShares', nodeid: dev.id })
    }
    const off = client.on('removeDeviceShare', (m: any) => done2(m))
    const off2 = client.on('deviceShareUpdate', (m: any) => { if (!m.nodeid || m.nodeid === dev.id) done2({}) })
    client.send({ action: 'removeDeviceShare', nodeid: dev.id, publicid, responseid: 'spa-share' })
    setTimeout(() => { off(); off2() }, 8000)
  }
  function moveTo(meshid: string) {
    if (meshid === dev.groupId) return
    const off = client.on('changeDeviceMesh', (m: any) => {
      if (m.responseid === 'spa-move') { toast(m.result === 'ok' ? 'Device moved to group' : 'Move failed: ' + (m.result ?? '')); off() }
    })
    client.send({ action: 'changeDeviceMesh', nodeids: [dev.id], meshid, responseid: 'spa-move' })
    setTimeout(() => off(), 8000)
  }
  const [procs, setProcs] = useState<{ pid: string; user?: string; cmd: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  async function loadProcs() {
    setBusy(true)
    try {
      const chunks = await runConsole(client, dev.id, 'ps')
      const list = parsePs(chunks)
      setProcs(list)
      if (!list.length) toast('No process reply from the agent')
    } catch { toast('Process query failed') }
    setBusy(false)
  }
  async function killProc(pid: string) {
    await runConsole(client, dev.id, `kill ${pid}`, 1500)
    toast(`Killed ${pid} — reload to refresh`)
  }
  const [msgBox, setMsgBox] = useState(false)
  const [dcdlg, setDcdlg] = useState<null | 'del' | 'uninst'>(null)
  const [mTitle, setMTitle] = useState('MeshCentral Next')
  const [mText, setMText] = useState('')
  const [mStyle, setMStyle] = useState<'toast' | 'messagebox'>('toast')
  function sendMsg() {
    if (!mText.trim()) return
    let offToast: () => void = () => { }; let offMsg: () => void = () => { }
    const done = (res: any) => { toast(/ok/i.test(String(res ?? 'ok')) ? 'Message delivered to ' + dev.name : 'Message: ' + res); offToast(); offMsg() }
    offToast = client.on('toast', (m: any) => { if (m.responseid === 'spa-msg') done(m.result) })
    offMsg = client.on('msg', (m: any) => { if (m.responseid === 'spa-msg') done(m.result) })
    if (mStyle === 'toast') client.send({ action: 'toast', nodeids: [dev.id], title: mTitle, msg: mText, responseid: 'spa-msg' })
    else client.send({ action: 'msg', type: 'messagebox', nodeid: dev.id, title: mTitle, msg: mText, timeout: 0, responseid: 'spa-msg' })
    setTimeout(() => { offToast(); offMsg(); setMsgBox(false) }, 6000)
    if (mStyle === 'toast') setMsgBox(false)
  }
  const ids = detail?.sys?.hardware?.identifiers
  const net = detail?.net
  const win = isWindows(dev)
  const tools: [string, string, any, boolean][] = [
    ['desktop', 'Desktop', MonitorPlay, dev.online],
    ['terminal', 'Terminal', Terminal, dev.online],
    ['files', 'Files', Files, dev.online],
    ['registry', 'Registry', Network, dev.online && win],
    ['software', 'Software', Package, dev.online && win],
    ['services', 'Services', Settings2, dev.online && win],
    ['console', 'Agent console', SquareTerminal, dev.online],
    ['sessions', 'User sessions', Users, dev.online && win],
    ['amt', 'Intel AMT', Cpu, dev.amt === 2],
  ]
  return (
    <div class="grid gap-3 text-[13px]">
      <div class="flex items-center gap-2">
        <span class={`w-2 h-2 rounded-full ${dev.online ? 'bg-ok' : 'bg-bad'}`} />
        <h2 class="font-semibold text-[14px]">{dev.name}</h2>
        <button class="p-1 rounded hover:bg-hover text-ink-dim" title="Edit device" onClick={() => setEditing(!editing)}><Pencil size={13} /></button>
        {lastSeen && <span class="ml-auto text-[11px] text-ink-dim" title="Last connectivity seen by the server">last seen {lastSeen}</span>}
      </div>
      {tl && (
        <div class="flex h-1.5 rounded-sm overflow-hidden gap-px" title="Power state — last 24h, 15 min per slot (green on · amber sleep · gray off)">
          {tl.map((p, i) => <div key={i} class="flex-1" style={{ background: p === 1 ? 'var(--color-ok, #3fb950)' : (p >= 2 && p <= 5) ? '#d29922' : p === 7 ? 'var(--color-ok, #3fb950)' : 'rgba(128,128,128,.25)' }} />)}
        </div>
      )}
      <div class="flex flex-wrap gap-1.5">
        {tools.filter(([, , , show]) => show).map(([kind, label, Icon]) => (
          <button key={kind} onClick={() => props.onTool(kind, dev)}
            class="h-7 px-2.5 rounded-md border border-line hover:border-accent hover:bg-hover text-[12px] flex items-center gap-1.5">
            <Icon size={13} class="text-accent-hi" /> {label}
          </button>
        ))}
        <button onClick={(e: any) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); props.onPower(dev, { x: Math.min(r.left, window.innerWidth - 200), y: r.bottom + 6 }) }}
          class="h-7 px-2.5 rounded-md border border-line hover:border-accent hover:bg-hover text-[12px] flex items-center gap-1.5" title="Power actions">
          <Power size={13} class="text-warn" /> Power <ChevronRight size={11} class="rotate-90" />
        </button>
      </div>
      {editing && (
        <div class="grid gap-2 rounded-md border border-line bg-raised/40 p-3">
          <input class="h-8 px-2 rounded-md bg-raised border border-line text-[13px]" value={eName} onInput={(e) => setEName((e.target as HTMLInputElement).value)} placeholder="Name" />
          <input class="h-8 px-2 rounded-md bg-raised border border-line text-[13px]" value={eTags} onInput={(e) => setETags((e.target as HTMLInputElement).value)} placeholder="Tags (comma separated)" />
          <input class="h-8 px-2 rounded-md bg-raised border border-line text-[13px]" value={eDesc} onInput={(e) => setEDesc((e.target as HTMLInputElement).value)} placeholder="Description" />
          <div class="flex flex-wrap gap-x-4 gap-y-1 items-center text-[12px]">
            {([[1, 'Notify connect'], [2, 'Notify disconnect'], [8, 'Desktop prompt'], [16, 'Terminal prompt'], [32, 'Files prompt'], [64, 'Privacy bar']] as [number, string][]).map(([b, l]) => (
              <label class="flex items-center gap-1.5"><input type="checkbox" checked={(eConsent & b) !== 0} onChange={(e: any) => setEConsent(p => e.target.checked ? (p | b) : (p & ~b))} />{l}</label>
            ))}
          </div>
          <div class="flex justify-end gap-2">
            <button onClick={() => setEditing(false)} class="h-7 px-2.5 rounded-md border border-line text-[12px] hover:bg-hover">Cancel</button>
            <button onClick={saveEdit} class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium">Save</button>
          </div>
        </div>
      )}
      <div class="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">
        <span class="text-ink-dim">Group</span>
        {props.groups && props.groups.length > 0 ? (
          <select class="h-6 px-1.5 rounded-md bg-raised border border-line text-[12px] text-ink" value={dev.groupId ?? ''}
            onInput={(e: any) => moveTo((e.target as HTMLSelectElement).value)}>
            {!dev.groupId && <option value="">(none)</option>}
            {props.groups.map(g => <option value={g.id}>{g.name}</option>)}
          </select>
        ) : <span>{dev.group}</span>}
        <span class="text-ink-dim">Consent</span>
        <span class="text-[12px]">{(() => { const c = dev.consent ?? 0; if (c === 0) return 'Server / group policy';
          return ([[1, 'Notify connect'], [2, 'Notify disconnect'], [8, 'Desktop prompt'], [16, 'Terminal prompt'], [32, 'Files prompt'], [64, 'Privacy bar']] as [number, string][]).filter(([b]) => (c & b) !== 0).map(([, l]) => l).join(', ') })()}</span>
        <span class="text-ink-dim">OS</span><span>{dev.os}</span>
        <span class="text-ink-dim">IP</span><span class="font-mono text-[12px]">{dev.ip}</span>
        {ids?.cpu_name && <><span class="text-ink-dim">CPU</span><span>{ids.cpu_name}</span></>}
        {detail?.last && <><span class="text-ink-dim">Last seen</span><span>{fmtTime(detail.last.time)}</span></>}
      </div>
      {net && (
        <div class="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">
          {Object.entries(net).slice(0, 4).map(([name, addrs]: [string, any]) => {
            const a = Array.isArray(addrs) ? addrs.find((x: any) => x.family === 'IPv4' && x.address !== '127.0.0.1') ?? addrs[0] : null
            return <span key={name} class="contents"><span class="text-ink-dim">{name}</span><span class="font-mono text-[12px]">{a?.address ?? '—'}</span></span>
          })}
        </div>
      )}
      <div class="grid gap-2 border-t border-line pt-3">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim">Guest sharing</div>
        {(shares ?? []).map((sh: any) => (
          <div key={sh.publicid} class="flex items-center gap-2 text-[12px]">
            <span class="w-32 truncate">{sh.shareName ?? sh.visitorName ?? 'guest'}</span>
            <span class="text-ink-dim w-24">{[sh.p & 1 ? 'term' : null, sh.p & 2 ? 'desk' : null, sh.p & 4 ? 'files' : null].filter(Boolean).join('+')}</span>
            {sh.url && <a class="text-accent-hi underline truncate flex-1" href={sh.url} target="_blank" rel="noreferrer" title={sh.url}>open link</a>}
            <span class="text-ink-dim">{sh.expireTime ? 'expires ' + new Date(sh.expireTime).toLocaleTimeString() : 'no expiry'}</span>
            <button class="p-1 rounded text-ink-dim hover:text-bad" title="Revoke share" onClick={() => deleteShare(sh.publicid)}><X size={13} /></button>
          </div>
        ))}
        <div class="flex items-center gap-2 text-[12px]">
          <input value={gName} onInput={(e) => setGName((e.target as HTMLInputElement).value)} placeholder="Guest name"
            class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] w-36 focus:outline-none focus:border-accent" />
          <select value={gMins} onInput={(e) => setGMins(Number((e.target as HTMLSelectElement).value))}
            class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px] text-ink">
            <option value={15}>15 min</option><option value={60}>1 hour</option><option value={240}>4 hours</option><option value={1440}>24 hours</option>
          </select>
          {([[1, 'term'], [2, 'desk'], [4, 'files']] as const).map(([bit, lbl]) => (
            <label key={lbl} class="flex items-center gap-1 text-ink-dim cursor-pointer">
              <input type="checkbox" checked={(gProto & bit) !== 0} onChange={() => toggleProto(bit)} class="accent-[var(--accent)]" />{lbl}
            </label>
          ))}
          <button disabled={!gName.trim() || gProto === 0} onClick={createShare}
            class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium">Create link</button>
        </div>
      </div>
      <div class="grid gap-2 border-t border-line pt-3">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim">Notes</div>
        <textarea value={notes} placeholder="Device notes…"
          onInput={(e) => setNotes((e.target as HTMLTextAreaElement).value)}
          onBlur={saveNotes}
          class="w-full h-16 p-2 rounded-md bg-raised border border-line text-[12px] focus:outline-none focus:border-accent resize-y" />
        <div class="flex items-center gap-2">
          <input value={mEvent} placeholder="Log a manual event for this device…"
            onInput={(e) => setMEvent((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => { if ((e as any).key === 'Enter') logManualEvent() }}
            class="flex-1 h-7 px-2 rounded-md bg-raised border border-line text-[12px] focus:outline-none focus:border-accent" />
          <button disabled={!mEvent.trim()} onClick={logManualEvent} class="h-7 px-2.5 rounded-md border border-line hover:bg-hover text-[12px] disabled:opacity-40">Log event</button>
          <button onClick={requestChat} disabled={!dev.online} title="Open chat with this device" class="h-7 px-2.5 rounded-md border border-line hover:bg-hover text-[12px] disabled:opacity-40 flex items-center gap-1.5"><MessageSquare size={13} />Chat</button>
        </div>
      </div>
      <div class="flex items-center gap-2 border-t border-line pt-3">
        <button disabled={!dev.online} title="Uninstall the agent from this device (dangerous)"
          onClick={() => setDcdlg('uninst')}
          class="h-7 px-2.5 rounded-md border border-line text-[12px] text-ink-dim hover:text-bad hover:border-bad disabled:opacity-40">Uninstall agent</button>
        <button title="Remove this device from the server"
          onClick={() => setDcdlg('del')}
          class="h-7 px-2.5 rounded-md border border-bad/50 text-[12px] text-bad hover:bg-bad/10"><Trash2 size={12} class="inline -mt-px" /> Delete device</button>
        <button class="ml-auto h-[var(--input-h)] px-3 rounded-md bg-raised border border-line hover:border-accent text-[12px] disabled:opacity-50"
          disabled={!dev.online || busy} onClick={loadProcs}>{busy ? 'Loading…' : 'Processes'}</button>
        <button class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line hover:border-accent text-[12px]"
          disabled={!dev.online} onClick={() => setMsgBox(true)}>Send message…</button>
      </div>
      {dcdlg && (
        <ConfirmCard
          title={dcdlg === 'del' ? 'Delete device' : 'Uninstall agent'}
          body={dcdlg === 'del'
            ? 'Delete device ' + dev.name + ' from MeshCentral Next? An online agent will re-register.'
            : 'Uninstall the MeshCentral Next agent from ' + dev.name + '? This cannot be undone remotely.'}
          danger={dcdlg === 'del'}
          yesLabel={dcdlg === 'del' ? 'Delete' : 'Uninstall'}
          onNo={() => setDcdlg(null)}
          onYes={() => {
            if (dcdlg === 'del') delDevice()
            else client?.send({ action: 'uninstallagent', nodeids: [dev.id] })
            setDcdlg(null)
          }} />
      )}
      {msgBox && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setMsgBox(false)}>
          <div class="rounded-card border border-line bg-surface p-5 w-[26rem] grid gap-3" onClick={(e) => e.stopPropagation()}>
            <div class="font-semibold text-[14px]">Message to {dev.name}</div>
            <select class="h-8 px-2 rounded-md bg-raised border border-line text-[12px] text-ink" value={mStyle}
              onInput={(e) => setMStyle((e.target as HTMLSelectElement).value as any)}>
              <option value="toast">Toast notification (auto-dismiss)</option>
              <option value="messagebox">Message box (until dismissed)</option>
            </select>
            <input class="h-8 px-2.5 rounded-md bg-raised border border-line text-[13px]" value={mTitle} onInput={(e) => setMTitle((e.target as HTMLInputElement).value)} placeholder="Title" />
            <textarea class="h-20 p-2 rounded-md bg-raised border border-line text-[13px]" value={mText} onInput={(e) => setMText((e.target as HTMLTextAreaElement).value)} placeholder="Message shown on the device…" />
            <div class="flex justify-end gap-2">
              <button onClick={() => setMsgBox(false)} class="h-8 px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button disabled={!mText.trim()} onClick={sendMsg} class="h-8 px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium">Send</button>
            </div>
          </div>
        </div>
      )}
      {procs && (
        <div class="grid gap-0.5 max-h-64 overflow-auto rounded-md border border-line">
          <div class="px-2 py-1 text-[11px] uppercase tracking-wide text-ink-dim sticky top-0 bg-surface">
            Processes ({procs.length})</div>
          {procs.map((p, i) => (
            <div key={i} class="flex items-center gap-2 px-2 py-0.5 text-[12px] hover:bg-hover group">
              <span class="font-mono text-ink-dim w-16 shrink-0">{p.pid}</span>
              <span class="text-ink-dim w-28 shrink-0 truncate">{p.user ?? ''}</span>
              <span class="truncate flex-1">{p.cmd}</span>
              {p.pid && <button class="opacity-0 group-hover:opacity-100 text-bad text-[11px] shrink-0"
                onClick={() => killProc(p.pid)}>kill</button>}
            </div>
          ))}
        </div>
      )}
      {detail?.events?.length > 0 && (
        <div class="grid gap-1">
          <div class="text-[11px] uppercase tracking-wide text-ink-dim">Recent events</div>
          {detail.events.map((e: any, i: number) => (
            <div key={i} class="flex gap-2 py-0.5 text-[12px]">
              <span class={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${e.action === 'disconnected' ? 'bg-bad' : e.action === 'connected' ? 'bg-ok' : 'bg-ink-dim'}`} />
              <span class="text-ink-dim/70 shrink-0 tabular-nums">{(e.time ?? e.msgtime) ? new Date(e.time ?? e.msgtime).toLocaleString() : ''}</span>
              <span class="text-ink-dim">{(e.msg ?? e.action ?? '').slice(0, 90)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SessionsPanel({ client, nodeid, name, onClose }: { client: any; nodeid: string; name: string; onClose: () => void }) {
  const [rows, setRows] = useState<any[] | null>(null)
  useEffect(() => {
    const off = client.on('msg', (m: any) => {
      if (m.type === 'userSessions' && m.nodeid === nodeid && m.data != null) {
        setRows(Array.isArray(m.data) ? m.data : Object.values(m.data))
      }
    })
    client.send({ action: 'msg', type: 'userSessions', nodeid })
    const t = setTimeout(() => { setRows(r => r ?? []) }, 8000)
    return () => { off(); clearTimeout(t) }
  }, [nodeid])
  return (
    <FloatingWindow name={name} tool="user sessions" icon={Users} onClose={onClose} width="34rem" height="50vh">
      <div class="flex-1 overflow-auto p-3">
        {rows === null ? <div class="text-[13px] text-ink-dim py-4">Querying agent…</div> : (
          <table class="w-full text-[12px]">
            <thead><tr class="text-left text-ink-dim border-b border-line">
              <th class="py-1 font-medium">Session</th><th class="py-1 font-medium">State</th><th class="py-1 font-medium">User</th></tr></thead>
            <tbody>
              {rows.map((r: any, i: number) => (
                <tr key={i} class="border-b border-line/40">
                  <td class="py-1 font-mono">{r.SessionId ?? r.sessionId}</td>
                  <td class="py-1">{r.State ?? r.state}</td>
                  <td class="py-1">{[r.Username ?? r.username, r.Domain ?? r.domain].filter(Boolean).join('\\')}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td class="py-3 text-ink-dim" colSpan={3}>No active sessions reported (or agent unsupported).</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </FloatingWindow>
  )
}
