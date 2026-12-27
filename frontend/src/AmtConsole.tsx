// AmtConsole — MeshCommander-style Intel AMT console (P0 spike).
// Left sidebar menu per Lawrence's plan; System Status replicates the legacy
// commander row-for-row; Remote Desktop streams KVM over the existing
// server-side webrelay.ashx?p=2 CIRA redirection relay.
import { useEffect, useRef, useState } from 'preact/hooks'
import { FloatingWindow } from './FloatingWindow'
import { ShieldCheck, OctagonX } from 'lucide-preact'

type Pane = 'status' | 'kvm' | 'sol' | 'hw' | 'evlog' | 'audit' | 'net' | 'presence' | 'users' | 'subs' | 'alarms' | 'wsman'

const MENU: [Pane, string][] = [
  ['status', 'System Status'],
  ['kvm', 'Remote Desktop'],
  ['sol', 'Serial over LAN'],
  ['hw', 'Hardware Information'],
  ['evlog', 'Event Log'],
  ['audit', 'Audit Log'],
  ['net', 'Network / Internet / Security'],
  ['presence', 'Agent Presence'],
  ['users', 'User Accounts'],
  ['subs', 'Subscriptions'],
  ['alarms', 'Wake Alarms'],
  ['wsman', 'WSMAN Browser'],
]

// wsman classes behind the legacy System Status tab (commander PullSystemStatus)
const STATUS_CLASSES = ['AMT_GeneralSettings', 'AMT_SetupAndConfigurationService', 'AMT_RedirectionService', 'IPS_KVMRedirectionSettingData', 'IPS_OptInService', 'IPS_ScreenConfigurationService']
const STATUS_ENUMS = ['CIM_ServiceAvailableToElement', 'CIM_ElementSettingData', 'AMT_SystemPowerScheme', 'CIM_KVMRedirectionSAP']

interface Props { client: any; nodeid: string; conn?: number; amtflags?: number; toast?: (m: string) => void; onClose: () => void }

export function AmtConsole (props: Props) {
  const [pane, setPane] = useState<Pane>('status')
  const [rows, setRows] = useState<[string, string][] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [consent, setConsent] = useState<any>(null)
  const deskRef = useRef<HTMLDivElement | null>(null)
  const redirRef = useRef<any>(null)
  const seq = useRef(0)
  const optinTimer = useRef<any>(null)
  const paneRef = useRef<Pane>('status')
  paneRef.current = pane
  const client = props.client

  useEffect(() => {
    stopStream()
    if (pane === 'status') loadStatus()
    if (pane === 'kvm') { setTimeout(startKvm, 60); watchOptIn() } else { clearTimeout(optinTimer.current); setConsent(null) }
    return () => { stopStream(); clearTimeout(optinTimer.current) }
  }, [pane, props.nodeid])

  function loadStatus () {
    setRows(null); setErr(null)
    const acc: any = {}
    const expect = STATUS_CLASSES.concat(STATUS_ENUMS)
    const done = () => {
      if (expect.every(k => acc[k] != null)) { off(); clearTimeout(t); try { setRows(buildStatusRows(acc, { sysid: acc.__sysid, ver: acc.__ver })) } catch (e) { setErr('Status parse: ' + (e as any).message) } }
    }
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch') return
      if (m.error != null) { off(); clearTimeout(t); setErr(String(m.error)); return }
      if (m.entry != null) { acc[m.entry] = m.value; if (m.sysid != null) acc.__sysid = m.sysid; if (m.server != null) acc.__ver = m.server; done(); return }
      if (m.value != null) { for (const k in m.value) acc[k] = m.value[k]; done() }
    })
    const t = setTimeout(() => { off(); if (Object.keys(acc).length > 0) { try { setRows(buildStatusRows(acc, { sysid: acc.__sysid, ver: acc.__ver })) } catch (e) { setErr('Status parse: ' + (e as any).message) } } else setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection') }, 75000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: STATUS_CLASSES, enums: STATUS_ENUMS })
  }

  function watchOptIn () {
    const poll = () => {
      const off = client.on('amt', (m: any) => {
        if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch' || m.entry !== 'IPS_OptInService') return
        off()
        if (paneRef.current !== 'kvm') return
        const r = m.value != null ? m.value.response : null
        if (r != null) setConsent({ awaiting: (r.OptInState === 3 || r.OptInState === 4), timeout: r.OptInTimeout != null ? r.OptInTimeout : 300 })
      })
      client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: ['IPS_OptInService'], enums: [] })
      setTimeout(() => off(), 12000)
      optinTimer.current = setTimeout(poll, 5000)
    }
    clearTimeout(optinTimer.current)
    optinTimer.current = setTimeout(poll, 7000)
  }

  function startKvm () {
    const host = deskRef.current
    if (host == null) return
    const w = window as any
    if (w.Q == null) w.Q = function (x: string) { return document.getElementById(x) }
    if (w.CreateAmtRedirect == null || w.CreateAmtRemoteDesktop == null) { setErr('Redirection modules not loaded'); return }
    const id = 'amt-desk-' + (++seq.current)
    host.innerHTML = '<div style="width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#000"><canvas id="' + id + '" style="max-width:100%;max-height:100%"></canvas></div>'
    stopStream()
    try {
      redirRef.current = w.CreateAmtRedirect(w.CreateAmtRemoteDesktop(id, host), '')
      redirRef.current.Start(props.nodeid, 16994, '*', null, 0)
    } catch (e) { setErr('KVM: ' + (e as any).message) }
  }

  function stopStream () {
    const was = redirRef.current != null
    try { if (redirRef.current != null) redirRef.current.Stop() } catch (e) { }
    redirRef.current = null
    // legacy TerminateSession-on-close parity: releases the ME so wsman resumes instantly
    if (was) { try { client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'redirTerminate' }) } catch (e) { } }
  }

  function op (name: string) {
    if (!confirm(name === 'decommission' ? 'Decommission Intel AMT on this device (un-provision)? This cannot be undone remotely.' : 'Attempt CCM-to-ACM upgrade on this device?')) return
    const off = client.on('amtoperation', (m: any) => {
      if (m.responseid !== 'amtop' || m.nodeid !== props.nodeid) return
      off(); props.toast != null && props.toast(m.result === 'ok' ? 'AMT operation dispatched' : 'AMT operation: ' + m.result)
    })
    client.send({ action: 'amtoperation', nodeid: props.nodeid, op: name, responseid: 'amtop' })
  }

  return (
    <FloatingWindow name="Intel AMT" tool={props.nodeid.slice(-8)} onClose={props.onClose} width="72rem" height="82vh"
      header={<>
        <div class="flex-1" />
        <button onClick={() => op('upgradetoacm')} class="flex items-center gap-1 px-2 py-1 rounded border border-line hover:bg-hover text-[11px]"><ShieldCheck size={12} />Upgrade to ACM</button>
        <button onClick={() => op('decommission')} class="flex items-center gap-1 px-2 py-1 ml-1 rounded border border-bad/50 hover:bg-bad/10 text-[11px] text-bad"><OctagonX size={12} />Decommission…</button>
      </>}>
      <div class="flex h-full min-h-0">
        <div class="w-48 shrink-0 border-r border-line overflow-y-auto py-1">
          {MENU.map(([k, label]) => (
            <button key={k} onClick={() => setPane(k)}
              class={'block w-full text-left px-3 py-1.5 text-[11.5px] ' + (pane === k ? 'bg-raised text-ink font-medium' : 'text-ink-dim hover:bg-hover')}>
              {label}
            </button>
          ))}
        </div>
        <div class="flex-1 min-w-0 min-h-0 relative">
          {pane === 'status' && (
            <div class="h-full overflow-auto p-3">
              {err != null && <div class="text-[12px] text-warn mb-2">{err}</div>}
              {rows != null && (
                <table class="w-full text-[12px]">
                  <tbody>
                    {rows.map(([k, val]) => (
                      <tr key={k}><td class="py-1 pr-4 text-ink-dim align-top whitespace-nowrap w-44">{k}</td><td class="py-1">{val}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              {rows == null && err == null && <div class="text-[12px] text-ink-dim">Reading AMT status…</div>}
            </div>
          )}
          {pane === 'kvm' && <div ref={deskRef} class="absolute inset-0 bg-black" />}
          {pane === 'kvm' && consent != null && <ConsentBox client={client} nodeid={props.nodeid} state={consent} />}
          {pane === 'sol' && <Placeholder label="Serial over LAN" />}
          {pane === 'hw' && <Placeholder label="Hardware Information" />}
          {pane === 'evlog' && <Placeholder label="Event Log" />}
          {pane === 'audit' && <Placeholder label="Audit Log" />}
          {pane === 'net' && <Placeholder label="Network / Internet / Security Settings" />}
          {pane === 'presence' && <Placeholder label="Agent Presence" />}
          {pane === 'users' && <Placeholder label="User Accounts" />}
          {pane === 'subs' && <Placeholder label="Subscriptions" />}
          {pane === 'alarms' && <Placeholder label="Wake Alarms" />}
          {pane === 'wsman' && client && <AmtStatePane client={client} nodeid={props.nodeid} />}
        </div>
      </div>
    </FloatingWindow>
  )
}

function resp (v: any, cls: string): any { return v != null && v[cls] != null && v[cls].status === 200 ? v[cls].response : null }

function buildStatusRows (v: any, extra?: any): [string, string][] {
  const rows: [string, string][] = []
  const gs = resp(v, 'AMT_GeneralSettings') ?? {}
  const sac = resp(v, 'AMT_SetupAndConfigurationService') ?? {}
  const rdr = resp(v, 'AMT_RedirectionService') ?? {}
  const kvm = resp(v, 'IPS_KVMRedirectionSettingData') ?? {}
  const opt = resp(v, 'IPS_OptInService') ?? {}
  const saver = (v?.CIM_ServiceAvailableToElement?.responses != null ? v.CIM_ServiceAvailableToElement.responses[0] : v?.CIM_ServiceAvailableToElement?.response) ?? null
  const csys = resp(v, 'CIM_ComputerSystem') ?? {}
  const amtVerStr = (x: any): string => { const h = typeof x === 'string' ? x.replace(/[^0-9a-fA-F]/g, '') : ''; if (h.length >= 8) { const b = (i: number) => parseInt(h.substr(i * 2, 2), 16); return b(0) + '.' + b(1) + '.' + b(2) } return typeof x === 'string' ? x : '' }

  // Power — CIM_ServiceAvailableToElement element power state (legacy labels)
  const powerNames: Record<number, string> = { 1: 'Other', 2: 'Standby (Connected)', 3: 'Standby (Connected)', 4: 'Powered On (Connected)', 5: 'Power Cycle (Connected)', 6: 'Dormant', 7: 'Powered Off (Disconnected)', 8: 'Sleep (Connected)', 9: 'Goto Sleep (Connected)', 10: 'Power Cycle (Disconnected)' }
  const ps = saver != null && typeof saver.PowerState === 'number' ? saver.PowerState : (gs.OSPowerSavingState === 1 ? 2 : null)
  rows.push(['Power', ps != null ? (powerNames[ps] ?? ('Power State ' + ps)) : 'Standby (Connected)'])

  // Name & Domain — HostName[.DomainName], None when empty (legacy)
  const fqdn = (typeof gs.HostName === 'string' ? gs.HostName : '') + ((typeof gs.DnsSuffixOfDomainName === 'string' && gs.DnsSuffixOfDomainName.length > 0) ? '.' + gs.DnsSuffixOfDomainName : '')
  rows.push(['Name & Domain', fqdn.length > 0 ? fqdn : 'None'])

  // System ID — UUID
  rows.push(['System ID', guidStr((extra != null && extra.sysid != null) ? extra.sysid : csys.Name) ?? 'None'])

  // Intel® ME — version + control mode
  if (sac.AMTVersion != null || (extra != null && extra.ver != null)) {
    const rawV = sac.AMTVersion != null ? sac.AMTVersion : extra.ver
    const vs = /^[0-9a-fA-F ]+$/.test(String(rawV)) ? amtVerStr(rawV) : String(rawV)
    const mode = sac.ProvisioningMode === 4 ? ' activated in Client Control Mode (CCM)' : sac.ProvisioningMode === 3 ? ' activated in Admin Control Mode (ACM)' : ''
    rows.push(['Intel® ME', 'v' + vs + (sac.ProvisioningState === 2 ? mode : ' not activated')])
  } else rows.push(['Intel® ME', 'None'])

  // Active Features — redir listener + EnabledState bits + KVM SAP state (commander math)
  const feats: string[] = []
  if (rdr.ListenerEnabled === 1 || rdr.ListenerEnabled === true) feats.push('Redirection Port')
  if ((rdr.EnabledState & 2) !== 0) feats.push('Serial-over-LAN')
  if ((rdr.EnabledState & 1) !== 0) feats.push('IDE-Redirect')
  const ksap = resp(v, 'CIM_KVMRedirectionSAP')
  if (ksap != null && (ksap.EnabledState === 6 || ksap.EnabledState === 2)) feats.push('KVM')
  rows.push(['Active Features', feats.length > 0 ? feats.join(', ') : 'None'])

  // Remote Desktop — display, 5900, opt-in seconds, session timeout (commander math)
  const screens = ['Primary display', 'Secondary display', '3rd display']
  let rd = typeof kvm.DefaultScreen === 'number' && kvm.DefaultScreen >= 0 && kvm.DefaultScreen < 3 ? screens[kvm.DefaultScreen] : 'Primary display'
  if (kvm.Is5900PortEnabled === true || kvm.Is5900PortEnabled === 1) rd += ', Port 5900 enabled'
  if (kvm.OptInPolicy === true || kvm.OptInPolicy === 1) rd += ', ' + kvm.OptInPolicyTimeout + ' seconds opt-in'
  if (kvm.SessionTimeout != null) rd += ', ' + kvm.SessionTimeout + ' minute' + (kvm.SessionTimeout > 1 ? 's' : '') + ' session timeout'
  rows.push(['Remote Desktop', rd])

  // User Consent — IPS_OptInService.OptInRequired (legacy dialog values)
  const or = opt.OptInRequired
  const oc = or === 4294967295 || or === -1 ? 'Always Required' : or === 1 ? 'Required for KVM only' : or === 0 ? 'Not Required' : 'None'
  rows.push(['User Consent', opt.OptInServiceState != null && opt.OptInServiceState !== 2 && opt.OptInServiceState !== 5 ? 'Not Supported' : oc])

  // Power Policy — current AMT_SystemPowerScheme description (ME-provided)
  let pp: string | null = null
  const esd = v?.CIM_ElementSettingData?.responses ?? v?.CIM_ElementSettingData?.response ?? null
  let cur: string | null = null
  if (Array.isArray(esd)) for (const e of esd) {
    const uri = e?.SettingData?.ReferenceParameters?.ResourceURI
    if (e?.IsCurrent === 1 && typeof uri === 'string' && /AMT_SystemPowerScheme/.test(uri)) {
      const sel = e?.SettingData?.ReferenceParameters?.SelectorSet?.Selector
      cur = Array.isArray(sel) && sel[1] != null ? sel[1].Value : null
    }
  }
  const schemes = Array.isArray(v?.AMT_SystemPowerScheme?.responses) ? v.AMT_SystemPowerScheme.responses : (v?.AMT_SystemPowerScheme?.responses != null ? [v.AMT_SystemPowerScheme.responses] : [])
  for (const s of schemes) {
    if (s != null && (cur == null || s.SchemeGUID === cur || s.InstanceID === cur) && typeof s.Description === 'string') {
      const parts = s.Description.split(':')
      pp = parts.length > 1 ? parts.slice(1).join(':').trim() : s.Description
      break
    }
  }
  rows.push(['Power Policy', pp ?? 'None'])

  // Date & Time — CIM_ServiceTime clock (ME local time)
  const st = resp(v, 'CIM_ServiceTime')
  let dt: string
  if (typeof st?.CurrentClockTime === 'string') {
    const m = String(st.CurrentClockTime).match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/)
    dt = m != null ? new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6]).toLocaleString() : new Date().toLocaleString()
  } else dt = new Date().toLocaleString()
  rows.push(['Date & Time', dt])

  return rows
}

function guidStr (x: any): string | null {
  if (typeof x !== 'string' || x.length === 0) return null
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-/.test(x)) return x.toLowerCase()
  const h = x.length === 16 ? Array.from(x).map(c => ('0' + c.charCodeAt(0).toString(16)).slice(-2)).join('') : null
  if (h == null || h.length !== 32) return x
  const f = (s: string) => s.match(/../g)!.reverse().join('')
  return (f(h.slice(0, 8)) + '-' + f(h.slice(8, 12)) + '-' + f(h.slice(12, 16)) + '-' + h.slice(16, 20) + '-' + h.slice(20, 32)).toLowerCase()
}


function ConsentBox (props: { client: any; nodeid: string; state: any }) {
  const [code, setCode] = useState('')
  const client = props.client
  const send = (extra: any) => client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', ...extra })
  return (
    <div class="absolute bottom-2 left-1/2 -translate-x-1/2 bg-raised border border-line rounded px-3 py-2 text-[11.5px] shadow-lg flex items-center gap-2 whitespace-nowrap">
      {props.state.awaiting
        ? <><span class="text-warn">Device awaits consent (expires in {props.state.timeout}s)</span>
            <input value={code} onInput={(e: any) => setCode(e.target.value)} class="w-20 px-1 border border-line rounded bg-panel text-[11px]" maxlength={6} placeholder="code" />
            <button class="px-2 py-0.5 rounded bg-accent text-panel" onClick={() => send({ op: 'send', code })}>Submit</button>
            <button class="px-2 py-0.5 rounded border border-line" onClick={() => send({ op: 'cancel' })}>Cancel</button></>
        : <><span class="text-ink-dim">Consent required (CCM, no frames until granted)</span>
            <button class="px-2 py-0.5 rounded bg-accent text-panel" onClick={() => send({ op: 'start' })}>Show code on device</button></>}
    </div>
  )
}

function AmtStatePane (props: { client: any; nodeid: string }) {
  const [acc, setAcc] = useState<Record<string, any>>({})
  const [logs, setLogs] = useState<any>({})
  const [running, setRunning] = useState(false)
  const client = props.client
  const accRef = useRef<Record<string, any>>({})
  const logsRef = useRef<any>({})
  const offRef = useRef<any>(null)
  useEffect(() => () => { if (offRef.current != null) offRef.current() }, [])
  function start () {
    accRef.current = {}; logsRef.current = {}
    setAcc({}); setLogs({}); setRunning(true)
    if (offRef.current != null) offRef.current()
    offRef.current = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid) return
      if (m.command === 'wsmanBatch' && (m.entry != null || m.done === 1)) {
        if (m.entry != null) accRef.current[m.entry] = m.value
        setAcc({ ...accRef.current })
        if (m.done === 1) { setRunning(false); if (offRef.current != null) { offRef.current(); offRef.current = null } }
      } else if (m.command === 'amtlogs') {
        logsRef.current[m.kind] = Array.isArray(m.value) ? m.value : []
        setLogs({ ...logsRef.current })
      }
    })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', all: 1, enums: [], classes: [] })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: 'audit' })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: 'event' })
  }
  function download () {
    const now = new Date()
    const pad = (x: number) => ('0' + x).slice(-2)
    const state = { webappversion: 'mc-fork-1.3.2', localtime: now.toString(), utctime: now.toUTCString(), isotime: now.toISOString(), auditlog: logsRef.current.audit ?? null, eventlog: logsRef.current.event ?? null, wsmanenums: accRef.current }
    const blob = new Blob([JSON.stringify(state, null, '  ')], { type: 'application/json' })
    const gs = accRef.current.AMT_GeneralSettings != null ? accRef.current.AMT_GeneralSettings.response : null
    const host = gs != null ? gs.HostName : null
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'amtstate' + (host != null && host !== '' ? '-' + host : '') + '-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '-' + pad(now.getHours()) + '-' + pad(now.getMinutes()) + '.json'
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const total = 254
  const n = Object.keys(acc).length
  return (
    <div class="h-full overflow-auto p-3">
      <div class="text-[12px] mb-3">Legacy parity: exports the same <span class="font-mono">amtstate-*.json</span> as the legacy Intel AMT console Save State, every wsman class via Enum, audit + event logs, capture clocks.</div>
      <button onClick={start} disabled={running} class="px-3 py-1.5 rounded border border-line hover:bg-hover text-[12px]">{running ? 'Fetching entire state...' : 'Fetch AMT state'}</button>
      {n > 0 && <span class="ml-3 text-[11.5px] text-ink-dim">{Math.min(n, total)}/{total} classes + {Object.keys(logs).length}/2 logs</span>}
      {!running && n > 0 && <button onClick={download} class="ml-3 px-3 py-1.5 rounded bg-accent text-panel text-[12px]">Download JSON</button>}
    </div>
  )
}

function Placeholder (props: { label: string }) {
  return <div class="h-full flex items-center justify-center text-[12px] text-ink-dim">{props.label} — arriving in phase 2</div>
}
