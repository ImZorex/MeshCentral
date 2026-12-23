import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  Monitor, Laptop, Server, Smartphone, Boxes, Power, Terminal, Files, Keyboard, Lock as LockIcon, Unlock,
  ChevronRight, MoonStar, RotateCcw, OctagonX, MonitorPlay, X, Trash2, Network, Package, Pencil, Settings2, Download, SquareTerminal, Cpu, Users, MessageSquare,
} from 'lucide-preact'
import type { McClient, McDevice } from '../mcclient'
import { useSort, SortHeader } from '../sort'
import { openAgentTerminal, protocolForDevice, type TerminalHandle } from '../terminal'
import { openFileSession, fmtSize, type FileEntry } from '../files'
import { openAgentDesktop } from '../desktop'
import { ServicesPanel } from '../ServicesPanel'
import { ConsolePanel } from '../ConsolePanel'
import { AmtPanel } from '../AmtPanel'
import { runConsole, parsePs } from '../console'
import { RegistryPanel } from '../RegistryPanel'
import { SoftwarePanel } from '../SoftwarePanel'

export interface Portal {
  client: McClient | null
  devices: McDevice[]
  connected: boolean
  toast: (s: string) => void
  selfId?: string
}

const iconFor = (d: McDevice) =>
  d.agentId === 17 ? Smartphone : (d.icon === 1 ? Server : d.icon === 2 ? Laptop : Monitor)

export function DevicesPage(props: { portal: Portal; groups?: { id: string; name: string }[] }) {
  const { portal } = props
  const { client, devices } = portal
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<McDevice | null>(null)
  const [details, setDetails] = useState<Record<string, any>>({})
  const [powerMenuFor, setPowerMenuFor] = useState<McDevice | null>(null)
  const powerMenuPosRef = useRef({ x: 0, y: 0 })
  const [pendingPower, setPendingPower] = useState<{ dev: McDevice, type: number, label: string } | null>(null)
  const [termDev, setTermDev] = useState<McDevice | null>(null)
  const [deskDev, setDeskDev] = useState<McDevice | null>(null)
  const deskStop = useRef<(() => void) | null>(null)
  const deskM = useRef<any>(null)
  const [deskLocked, setDeskLocked] = useState<boolean | null>(null)
  const [deskDisplays, setDeskDisplays] = useState<{ sel: number; list: Record<number, string> } | null>(null)
  const deskWin = useRef<HTMLDivElement | null>(null)

  // Header drag-to-move (window uses explicit left/top once moved; CSS resize stays on the corner)
  function deskDragStart(e: any) {
    if ((e.target as HTMLElement).closest('button')) return
    const el = deskWin.current
    if (!el) return
    const startX = e.clientX, startY = e.clientY
    const rect = el.getBoundingClientRect()
    el.style.left = rect.left + 'px'; el.style.top = rect.top + 'px'; el.style.right = 'auto'
    const move = (ev: MouseEvent) => { el.style.left = rect.left + (ev.clientX - startX) + 'px'; el.style.top = rect.top + (ev.clientY - startY) + 'px' }
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    e.preventDefault()
  }
  const termHolder = useRef<HTMLDivElement | null>(null)
  const termHandle = useRef<TerminalHandle | null>(null)
  const [filesDev, setFilesDev] = useState<McDevice | null>(null)
  const [regDev, setRegDev] = useState<McDevice | null>(null)
  const [svcDev, setSvcDev] = useState<McDevice | null>(null)
  const [consoleDev, setConsoleDev] = useState<McDevice | null>(null)
  const [sessDev, setSessDev] = useState<McDevice | null>(null)
  const [amtDev, setAmtDev] = useState<McDevice | null>(null)
  const [swDev, setSwDev] = useState<McDevice | null>(null)
  const [fileList, setFileList] = useState<FileEntry[] | null>(null)
  const [filePath, setFilePath] = useState<string[]>([])
  const [fileBusy, setFileBusy] = useState<string | null>(null)
  const fileSess = useRef<any>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)

  const filtered = useMemo(() =>
    devices.filter(d => !q || (d.name + d.group + d.os + d.ip).toLowerCase().includes(q.toLowerCase())), [q, devices])
  const su = useSort(filtered, { name: (d: McDevice) => d.name, group: (d: McDevice) => d.group, os: (d: McDevice) => d.os, ip: (d: McDevice) => d.ip }, 'name')
  const rows = su.sorted

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'Escape') { if (amtDev) { setAmtDev(null); return } if (sessDev) { setSessDev(null); return } if (consoleDev) { setConsoleDev(null); return } if (svcDev) { setSvcDev(null); return } if (regDev) { setRegDev(null); return } if (swDev) { setSwDev(null); return } if (filesDev) { setFilesDev(null); return } if (termDev) { setTermDev(null); return } setPowerMenuFor(null); setPendingPower(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [termDev, filesDev, deskDev, regDev, swDev])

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

  useEffect(() => {
    if (!filesDev || !client) return
    const sess = openFileSession(client, filesDev.id)
    fileSess.current = sess
    setFileList(null); setFilePath([])
    sess.ready().then(async () => {
      const r = await sess.ls('/')
      setFileList(r.files || []); setFilePath([''])
    }).catch(() => portal.toast('File session failed'))
    return () => { sess.close(); fileSess.current = null }
  }, [filesDev])

  async function navFiles(path: string[]) {
    if (!fileSess.current) return
    setFileBusy('listing')
    try {
      const joined = '/' + path.filter(Boolean).join('/')
      const r = await fileSess.current.ls(joined)
      setFileList(r.files || []); setFilePath(path.length ? path : [''])
    } catch { portal.toast('Cannot open folder') }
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
      portal.toast('Downloaded ' + f.n)
    } catch { portal.toast('Download failed') }
    setFileBusy(null)
  }

  async function deleteFile(f: FileEntry) {
    if (!fileSess.current) return
    try { await fileSess.current.rm('/' + filePath.filter(Boolean).join('/'), f.n); navFiles(filePath); portal.toast('Deleted ' + f.n) } catch { portal.toast('Delete failed') }
  }

  useEffect(() => {
    if (!termDev || !termHolder.current || !client) return
    const announce = (nid: string, rurl: string) => client.send({ action: 'msg', type: 'tunnel', nodeid: nid, value: rurl, usage: 1 })
    termHandle.current = openAgentTerminal(termHolder.current, {
      nodeid: termDev.id, protocol: protocolForDevice(termDev.agentId),
      getAuthCookies: (cb) => {
        const off = client.on('authcookie', (m) => { cb(m.cookie, m.rcookie); off() })
        setTimeout(() => off(), 8000)
        client.send({ action: 'authcookie', nodeid: termDev.id })
      }
    }, announce, (s) => { if (s.startsWith('closed') || s === 'error') portal.toast('Terminal session ended') })
    return () => { termHandle.current?.dispose(); termHandle.current = null }
  }, [termDev])

  useEffect(() => {
    if (!deskDev || !client) return
    let stop: (() => void) | null = null
    let cancelled = false
    const id = window.setTimeout(() => {
      openAgentDesktop(client, deskDev.id, 'mc-desktop-canvas')
        .then(r => { if (cancelled) r.stop(); else { stop = r.stop; deskStop.current = r.stop; deskM.current = r.m
          r.m.onRemoteInputLockChanged = (_: any, locked: boolean) => setDeskLocked(locked)
          r.m.SendRemoteInputLock(2) // query current state (agent replies via the callback above)
          r.m.onDisplayinfo = (_x: any, list: any, sel: number) => setDeskDisplays({ sel, list })
          try { r.m.GetDisplayNumbers() } catch { }
          setTimeout(() => { if (!cancelled) { try { r.m.GetDisplayNumbers() } catch { } } }, 5000) // retry once KVM stream is up
        } })
        .catch(() => portal.toast('Desktop session failed'))
    }, 150) // let the canvas mount before the viewer binds to its id
    // NOTE: no Esc-to-close here on purpose — Escape is a heavily used remote key
    // (dialogs, games, VS Code, browsers). Close via the header X button instead.
    return () => { cancelled = true; clearTimeout(id); deskM.current = null; setDeskLocked(null); setDeskDisplays(null); try { stop?.(); deskStop.current = null } catch { /* closed */ } }
  }, [deskDev])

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
    const off = client.on('getDeviceDetails', (m: any) => {
      if (m.type === 'csv' && typeof m.data === 'string') {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([m.data], { type: 'text/csv' }))
        a.download = 'meshcentral-devices.csv'; a.click(); URL.revokeObjectURL(a.href)
        portal.toast('Exported ' + rows.length + ' devices'); off()
      }
    })
    client.send({ action: 'getDeviceDetails', nodeids: rows.map(r => r.id), tz: 'd', tf: 'd', l: 'en', type: 'csv' })
    setTimeout(() => off(), 10000)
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
      </div>

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead>
            <tr class="text-ink-dim text-left border-b border-line">
              <SortHeader u={su} col="name" label="Device" cls="h-[var(--row-h)]" />
              <SortHeader u={su} col="group" label="Group" />
              <SortHeader u={su} col="os" label="OS" />
              <SortHeader u={su} col="ip" label="Address" />
              <th class="px-3 font-medium text-right h-[var(--row-h)]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colspan={5} class="px-3 text-center text-ink-dim py-8">No devices match.</td></tr>}
            {rows.map(d => (
              <tr key={d.id} onClick={() => setSelected(d)}
                class={`h-[var(--row-h)] border-b border-line/50 last:border-0 cursor-pointer ${selected?.id === d.id ? 'bg-hover' : 'hover:bg-hover'} transition-colors`}>
                <td class="px-3">
                  <span class="flex items-center gap-2.5">
                    <span class={`w-2 h-2 rounded-full shrink-0 ${d.online ? 'bg-ok' : 'bg-bad'}`} />
                    <span class="flex items-center gap-2"><span class="text-ink-dim">{(() => { const I = iconFor(d); return <I size={16} /> })()}</span><span class="font-medium">{d.name}</span>{d.amt ? <span class={"text-[9px] px-1 py-px rounded border font-medium " + (d.amt === 2 ? 'text-accent-hi border-accent/40' : 'text-warn border-warn/40')} title={d.amt === 2 ? 'Intel AMT: activated' : 'Intel AMT: pre-provisioning'}>AMT</span> : null}</span>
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
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Remote desktop"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setDeskDev(d) }}><MonitorPlay size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Terminal"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setTermDev(d) }}><Terminal size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Files"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setFilesDev(d) }}><Files size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Registry editor (Windows)"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setRegDev(d) }}><Network size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Installed software"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setSwDev(d) }}><Package size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Services"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setSvcDev(d) }}><Settings2 size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Agent console"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setConsoleDev(d) }}><SquareTerminal size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="User sessions"
                      onClick={(ev) => { ev.stopPropagation(); if (d.online) setSessDev(d) }}><Users size={15} /></button>
                    {d.amt === 2 && <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Intel AMT (CIRA wsman)"
                      onClick={(ev) => { ev.stopPropagation(); setAmtDev(d) }}><Cpu size={15} />
                    </button>}
                    <ChevronRight size={15} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
          <DetailPane dev={selected} detail={details[selected.id]} client={client!} toast={portal.toast} groups={props.groups} selfId={portal.selfId} />
        </div>
      )}

      {powerMenuFor && (
        <div class="fixed inset-0 z-20" onClick={() => setPowerMenuFor(null)}>
          <div ref={(el: any) => { if (el) { el.style.left = powerMenuPosRef.current.x + 'px'; el.style.top = powerMenuPosRef.current.y + 'px' } }}
            class="absolute rounded-card border border-line bg-surface shadow-lg py-1 text-[13px] min-w-[11rem]" onClick={(ev) => ev.stopPropagation()}>
            <div class="px-3 py-1.5 text-[11px] uppercase tracking-wide text-ink-dim">{powerMenuFor.name}</div>
            <PowerItem label="Sleep" icon={MoonStar} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 4, label: 'sleep' }); setPowerMenuFor(null) }} />
            <PowerItem label="Restart / Reset" icon={RotateCcw} onClick={() => { setPendingPower({ dev: powerMenuFor, type: 3, label: 'reset' }); setPowerMenuFor(null) }} />
            <PowerItem label="Power off" icon={OctagonX} danger onClick={() => { setPendingPower({ dev: powerMenuFor, type: 2, label: 'power off' }); setPowerMenuFor(null) }} />
            {powerMenuFor.amt === 2 && <>
              <div class="mx-3 my-1 border-t border-line/50" />
              <div class="px-3 py-0.5 text-[10px] uppercase tracking-wide text-ink-dim">Intel AMT</div>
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

      {deskDev && (
        <div ref={deskWin} class="fixed z-30 rounded-card border border-line bg-black shadow-2xl flex flex-col overflow-hidden"
          style={{ top: '8vh', left: '12vw', width: '70vw', height: '74vh', resize: 'both', minWidth: '360px', minHeight: '220px', maxWidth: '96vw', maxHeight: '92vh' }}>
          <div class="h-10 px-3 flex items-center gap-2 border-b border-line bg-raised text-[13px] shrink-0 select-none" style={{ cursor: 'move' }}
            onMouseDown={deskDragStart}>
            <MonitorPlay size={14} class="text-accent-hi" /><span class="font-medium">{deskDev.name}</span>
            <span class="text-ink-dim text-[12px]">agent remote desktop</span>
            <button class="ml-auto h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1 disabled:opacity-40"
              title="Send Ctrl-Alt-Del to the remote machine"
              onClick={() => { try { deskM.current && deskM.current.sendcad() } catch { /* tunnel closing */ } }}><Keyboard size={13} /> Ctrl-Alt-Del</button>
            <button class="h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1"
              title="Lock/unlock the remote user's keyboard and mouse"
              onClick={() => { const m = deskM.current; if (m) { m.SendRemoteInputLock(deskLocked ? 0 : 1) } }}>
              {deskLocked ? <><LockIcon size={13} /> Input locked</> : <><Unlock size={13} /> Input live</>}</button>
            {deskDisplays && Object.keys(deskDisplays.list).length > 0 && (
              <select title="Remote display / session" class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px]"
                value={deskDisplays.sel} onFocus={() => { try { deskM.current && deskM.current.GetDisplayNumbers() } catch { } }}
                onInput={(e: any) => { const m = deskM.current; if (!m) return; const v = +e.target.value
                  try { m.SetDisplay(v); setDeskDisplays(d => d && { sel: v, list: d.list }) } catch { } }}>
                {Object.entries(deskDisplays.list).map(([d, label]) => <option key={d} value={d}>{String(label)}</option>)}
              </select>
            )}
            <button class="p-1 rounded hover:bg-hover" title="Close" onClick={() => setDeskDev(null)}><X size={15} /></button>
          </div>
          <div class="flex-1 min-h-0 flex items-center justify-center">
            <canvas id="mc-desktop-canvas" width={1280} height={800} style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%', cursor: 'crosshair' }} tabIndex={0} />
          </div>
        </div>
      )}

      {termDev && (
        <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
          <div class="h-10 px-3 flex items-center gap-2 border-b border-line bg-raised text-[13px] shrink-0">
            <Terminal size={14} class="text-accent-hi" /><span class="font-medium">{termDev.name}</span>
            <span class="text-ink-dim text-[12px]">agent terminal</span>
            <button class="ml-auto p-1 rounded hover:bg-hover" onClick={() => setTermDev(null)}>Close</button>
          </div>
          <div ref={termHolder} class="flex-1 min-h-0" />
        </div>
      )}

      {filesDev && (
        <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
          <div class="h-10 px-3 flex items-center gap-1 border-b border-line bg-raised text-[13px] shrink-0">
            <Files size={14} class="text-accent-hi mr-1" /><span class="font-medium mr-2">{filesDev.name}</span>
            <button class="px-1.5 rounded hover:bg-hover" onClick={() => { if (filePath.length > 1) navFiles(filePath.slice(0, -1)) }}>:..</button>
            {filePath.map((seg, i) => (
              <span class="flex items-center"><span class="text-ink-dim">/</span>
                <button class="px-1 rounded hover:bg-hover text-ink-soft" onClick={() => navFiles(filePath.slice(0, i + 1))}>{seg || 'root'}</button></span>
            ))}
            {fileBusy && <span class="ml-3 text-accent-hi text-[12px]">{fileBusy}</span>}
            <button class="ml-auto p-1 rounded hover:bg-hover" onClick={() => setFilesDev(null)}>Close</button>
          </div>
          <div class="flex-1 overflow-auto">
            {!fileList && <div class="p-4 text-ink-dim text-[13px]">Opening file session…</div>}
            {fileList && fileList.length > 0 && (
              <table class="w-full text-[13px]">
                <tbody>
                  {fileList.map(f => (
                    <tr class="border-b border-line/50 last:border-0 hover:bg-hover">
                      <td class="px-3 py-1.5 cursor-pointer" onClick={() => f.d && navFiles([...filePath, f.n])}>
                        <span class="flex items-center gap-2"><Boxes size={14} class={f.d ? 'text-accent-hi' : 'text-ink-dim'} /><span class={f.d ? 'font-medium' : ''}>{f.n}</span></span>
                      </td>
                      <td class="px-3 py-1.5 text-right text-ink-dim tabular-nums">{f.s != null ? fmtSize(f.s) : ''}</td>
                      <td class="px-3 py-1.5 text-right">
                        {!f.d && <button class="text-ink-soft mr-2 hover:text-ink" onClick={() => downloadFile(f)}>Download</button>}
                        <button class="text-bad hover:opacity-80" onClick={() => deleteFile(f)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
      {regDev && client && (
        <RegistryPanel client={client} dev={{ id: regDev.id, name: regDev.name, agentId: regDev.agentId, os: regDev.os }} toast={portal.toast} onClose={() => setRegDev(null)} />
      )}
      {svcDev && client && (
        <ServicesPanel client={client} nodeid={svcDev.id} toast={portal.toast} onClose={() => setSvcDev(null)} />
      )}
      {consoleDev && client && (
        <ConsolePanel client={client} nodeid={consoleDev.id} toast={portal.toast} onClose={() => setConsoleDev(null)} />
      )}
      {sessDev && (
        <SessionsPanel client={client} nodeid={sessDev.id} name={sessDev.name} onClose={() => setSessDev(null)} />
      )}
      {amtDev && client && (
        <AmtPanel client={client} nodeid={amtDev.id} amtflags={amtDev.amtflags} toast={portal.toast} onClose={() => setAmtDev(null)} />
      )}
      {swDev && client && (
        <SoftwarePanel client={client} dev={{ id: swDev.id, name: swDev.name }} toast={portal.toast} onClose={() => setSwDev(null)} />
      )}
    </div>
  )
}

function PowerItem(props: { label: string; icon: any; danger?: boolean; onClick: () => void }) {
  const I = props.icon
  return <button onClick={props.onClick} class={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left hover:bg-hover ${props.danger ? 'text-bad' : ''}`}><I size={14} /> {props.label}</button>
}

function fmtTime(t?: number) { return t ? new Date(t).toLocaleString() : '—' }

function DetailPane(props: { dev: McDevice; detail?: any; client: McClient; toast: (s: string) => void; groups?: { id: string; name: string }[]; selfId?: string }) {
  const { dev, detail, client, toast } = props
  const [tl, setTl] = useState<number[] | null>(null)
  useEffect(() => {
    setTl(null)
    const off = client.on('powertimeline', (m: any) => {
      if (m.nodeid === dev.id && Array.isArray(m.timeline)) {
        // [startPwr, startTimeUTC_s, pwr, [dsec,pwr]...] -> 96 x 15min buckets over last 24h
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
    // Optimistic: the event broadcast (which the Events view reconciles) is the real proof of success;
    // the direct ack listener above overrides it if the server responds with a failure.
    setTimeout(() => { if (!acked) toast('Event logged'); off() }, 1500)
    setMEvent('')
  }
  function requestChat() {
    if (!client) return
    client.send({ action: 'meshmessenger', nodeid: dev.id }) // opens chat page on the device
    // Server splits the id on RAW slashes (legacy encodeURIComponentEx keeps them):
    // meshmessenger/<nodeid(3 segs)>/<userid(3 segs)> = 7 parts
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
  const [gProto, setGProto] = useState<number>(2) // 1 terminal, 2 desktop, 4 files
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
    // removeDeviceShare acks on several paths (some without echoing responseid) — accept any of them + deviceShareUpdate as confirmation.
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
  const [mTitle, setMTitle] = useState('MeshCentral')
  const [mText, setMText] = useState('')
  const [mStyle, setMStyle] = useState<'toast' | 'messagebox'>('toast')
  function sendMsg() {
    if (!mText.trim()) return
    let offToast: () => void = () => {}; let offMsg: () => void = () => {}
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
          onClick={() => { if (window.confirm('Uninstall MeshCentral agent from ' + dev.name + '?')) client?.send({ action: 'uninstallagent', nodeids: [dev.id] }) }}
          class="h-7 px-2.5 rounded-md border border-line text-[12px] text-ink-dim hover:text-bad hover:border-bad disabled:opacity-40">Uninstall agent</button>
        <button title="Remove this device from the server"
          onClick={() => { if (window.confirm('Delete device ' + dev.name + ' from MeshCentral? An online agent will re-register.')) delDevice() }}
          class="h-7 px-2.5 rounded-md border border-bad/50 text-[12px] text-bad hover:bg-bad/10"><Trash2 size={12} class="inline -mt-px" /> Delete device</button>
      </div>
      <div class="flex gap-2">
        <button class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line hover:border-accent text-[12px] disabled:opacity-50"
          disabled={!dev.online || busy} onClick={loadProcs}>{busy ? 'Loading…' : 'Processes'}</button>
        <button class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line hover:border-accent text-[12px]"
          disabled={!dev.online} onClick={() => setMsgBox(true)}>Send message…</button>
      </div>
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
    const t = setTimeout(() => { setRows(r => r ?? []) }, 8000) // empty = treat as no answer/no sessions
    return () => { off(); clearTimeout(t) }
  }, [nodeid])
  return (
    <div class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center" onClick={onClose}>
      <div class="w-[540px] max-w-[92vw] rounded-lg border border-line bg-surface p-4" onClick={(e: any) => e.stopPropagation()}>
        <div class="flex items-center mb-3">
          <span class="text-[14px] font-semibold">Active user sessions — {name}</span>
          <button class="ml-auto p-1 text-ink-dim hover:text-ink" onClick={onClose}><X size={16} /></button>
        </div>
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
    </div>
  )
}
