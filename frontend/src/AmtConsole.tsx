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
const PANE_ENUMS: Record<string, string[]> = {
  hw: ['CIM_BIOSElement', 'CIM_Processor', 'CIM_PhysicalMemory', 'CIM_MediaAccessDevice', 'CIM_Card', 'CIM_Chip', 'CIM_SoftwareIdentity', 'Win32_ComputerSystemProduct', 'AMT_ComputerSystemPackage'],
  users: ['CIM_Account', 'CIM_AccountOnSystem', 'CIM_AccountManagementService'],
  subs: ['AMT_EventSubscriber', 'AMT_SNMPEventSubscriber', 'CIM_AbstractIndicationSubscription'],
  presence: ['AMT_AgentPresenceService', 'AMT_AgentPresenceWatchdog', 'AMT_AgentPresenceInterfacePolicy', 'AMT_ManagementPresenceRemoteSAP'],
  alarms: ['AMT_AlarmClockService', 'IPS_AlarmClockOccurrence'],
  net: ['AMT_EthernetPortSettings', 'AMT_RemoteAccessService', 'AMT_TLSSettingData', 'AMT_PublicKeyCertificate', 'CIM_IEEE8021xSettings', 'IPS_IPv6PortSettings'],
}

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
    if (pane === 'kvm') { startKvm(); setConsent(null); optinTimer.current = setTimeout(() => { if (paneRef.current === 'kvm') setConsent({ phase: 'code-shown' }) }, 9000) } else { clearTimeout(optinTimer.current); setConsent(null) }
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



  function restartKvm () { stopStream(); setTimeout(startKvm, 600) }
  function cancelKvm () { stopStream() }

  function startKvm () {
    const w0 = window as any; w0.__kvmcalls = (w0.__kvmcalls || 0) + 1
    const host = deskRef.current
    if (host == null) { w0.__kvmbail = (w0.__kvmbail || 0) + 1; return }
    const w = window as any
    if (w.Q == null) w.Q = function (x: string) { return document.getElementById(x) }
    if (w.CreateAmtRedirect == null || w.CreateAmtRemoteDesktop == null) { setErr('Redirection modules not loaded'); return }
    const id = 'amt-desk-' + (++seq.current)
    host.innerHTML = '<div style="width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#000"><canvas id="' + id + '" style="max-width:100%;max-height:100%"></canvas></div>'
    stopStream()
    try {
      redirRef.current = w.CreateAmtRedirect(w.CreateAmtRemoteDesktop(id, host), '')
      w0.__kvmsockwatch = (w0.__kvmsockwatch || 0) + 1
      w0.__kvmurl = (redirRef.current as any).url || ''
      { }
      ;(window as any).__amtredir = redirRef.current
      try { redirRef.current.Start(props.nodeid, 16994, '*', null, 0); w0.__kvmstarted = (w0.__kvmstarted || 0) + 1; const s0: any = redirRef.current.socket; if (s0 != null) { const pv = s0.onclose; s0.onclose = function (ev: any) { w0.__kvmclose = 'code:' + ev.code + (ev.reason ? ' reason:' + String(ev.reason).slice(0, 50) : ''); if (typeof pv === 'function') { try { pv.apply(this, arguments) } catch (e) { } } }; s0.onerror = function () { w0.__kvmclose = w0.__kvmclose || 'ws-error' } } } catch (e: any) { const w = window as any; w.__kvmerrs = w.__kvmerrs || []; if (w.__kvmerrs.length < 6) w.__kvmerrs.push('Start(): ' + String(e && (e.stack ? String(e.stack).slice(0, 120) : e.message || e))) }
    } catch (e) { setErr('KVM: ' + (e as any).message) }
  }

  function stopStream (noTerminate?: boolean) {
    const was = redirRef.current != null
    try { if (redirRef.current != null) redirRef.current.Stop() } catch (e) { }
    redirRef.current = null
    // TerminateSession releases the ME on pane close — but NEVER after a code accept:
    // that would kill the session the ME just admitted (this ate the whole stream)
    if (was && !noTerminate) { try { client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'redirTerminate' }) } catch (e) { } }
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
          {pane === 'kvm' && <ConsentBox client={client} nodeid={props.nodeid} state={consent || { phase: 'checking' }} onGranted={startKvm} onRestart={restartKvm} onCancel={cancelKvm} onCodeShown={() => setConsent({ phase: 'code-shown' })} />}
          {pane === 'sol' && <Placeholder label="Serial over LAN" />}
          {pane === 'hw' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.hw} />}
          {pane === 'evlog' && client && <LogPane client={client} nodeid={props.nodeid} kind="event" />}
          {pane === 'audit' && client && <LogPane client={client} nodeid={props.nodeid} kind="audit" />}
          {pane === 'net' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.net} />}
          {pane === 'presence' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.presence} />}
          {pane === 'users' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.users} />}
          {pane === 'subs' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.subs} />}
          {pane === 'alarms' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.alarms} />}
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


function EnumPane (props: { client: any; nodeid: string; classes: string[] }) {
  const [acc, setAcc] = useState<Record<string, any>>({})
  const client = props.client
  useEffect(() => {
    setAcc({})
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch') return
      if (m.error != null) { setAcc({ __error: m.error }); return }
      if (m.entry != null) setAcc((a: any) => ({ ...a, [m.entry]: m.value }))
      else if (m.value != null) setAcc((a: any) => ({ ...a, ...m.value }))
    })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: [], enums: props.classes })
    return () => { off() }
  }, [props.nodeid])
  const done = props.classes.filter(k => acc[k] != null).length
  return (
    <div class="h-full overflow-auto p-3">
      {acc.__error != null && <div class="text-[12px] text-warn mb-2">{String(acc.__error)}</div>}
      {done === 0 && <div class="text-[12px] text-ink-dim">Reading {props.classes.length} WSMAN classes…</div>}
      {done > 0 && <div class="text-[10.5px] text-ink-dim mb-2">{done}/{props.classes.length} classes read{done < props.classes.length ? '…' : ''}</div>}
      {props.classes.map(cls => (
        <div key={cls} class="mb-4">
          {acc[cls] != null && <div class="text-[11px] font-medium text-ink mb-1">{cls.replace(/^(CIM|AMT|IPS|Win32)_/, '').replace(/([a-z])([A-Z])/g, '$1 $2')}<span class="text-ink-dim font-normal"> · {cls}</span></div>}
          {acc[cls] != null && acc[cls].status !== 200 && <div class="text-[11px] text-warn">no data (status {acc[cls].status})</div>}
          {acc[cls] != null && acc[cls].status === 200 && clsRows(acc[cls]).map((r: any, ri: number) => (
            <div key={ri} class="mb-2 border border-line rounded overflow-hidden">
              {r.map(([k, v]: [string, string]) => (
                <div key={k} class="flex text-[11.5px] border-b border-line last:border-0">
                  <div class="w-56 shrink-0 px-2 py-0.5 text-ink-dim bg-raised/40 whitespace-nowrap overflow-hidden text-ellipsis">{k}</div>
                  <div class="px-2 py-0.5 font-mono break-all">{v}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function clsRows (ent: any): [string, string][][] {
  const list = Array.isArray(ent.responses) ? ent.responses : (ent.response != null ? [ent.response] : [])
  return list.map((inst: any) => Object.keys(inst ?? {})
    .filter(k => !/^(Header|__|ReferenceParameters|SelectorSet|Address|Port|CreationClass|SystemCreation|ElementName$)/.test(k) && (typeof inst[k] !== 'object' || inst[k] == null))
    .map((k: string) => [k, String(inst[k])] as [string, string]))
    .filter((r: [string, string][]) => r.length > 0)
}

function LogPane (props: { client: any; nodeid: string; kind: 'audit' | 'event' }) {
  const [list, setList] = useState<any[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const client = props.client
  useEffect(() => {
    setList(null); setErr(null)
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'amtlogs' || m.kind !== props.kind) return
      off(); clearTimeout(t)
      if (m.error != null) { setErr(String(m.error)); return }
      setList(Array.isArray(m.value) ? m.value : [])
    })
    const t = setTimeout(() => { off(); setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection') }, 45000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: props.kind })
    return () => { off(); clearTimeout(t) }
  }, [props.nodeid, props.kind])
  const cols: [string, string][] = props.kind === 'audit'
    ? [['Time', 'Time'], ['AuditApp', 'Application'], ['Event', 'Event'], ['Initiator', 'Initiator']]
    : []
  return (
    <div class="h-full overflow-auto p-3">
      {err != null && <div class="text-[12px] text-warn mb-2">{err}</div>}
      {list != null && list.length === 0 && <div class="text-[12px] text-ink-dim">Log empty — {props.kind === 'audit' ? 'no audit entries' : 'no message log entries'}</div>}
      {list != null && cols.length > 0 && (
        <table class="w-full text-[11.5px]">
          <thead><tr class="text-left text-ink-dim">{cols.map(([, lab]) => <th key={lab} class="py-1 pr-4 font-normal">{lab}</th>)}</tr></thead>
          <tbody>
            {list.map((e: any, i: number) => (
              <tr key={i} class="border-t border-line">
                {cols.map(([k]) => <td key={k} class="py-0.5 pr-4 align-top whitespace-pre-wrap">{String(e[k] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list != null && cols.length === 0 && (
        <div>{list.map((e: any, i: number) => <div key={i} class="text-[11.5px] py-0.5 border-b border-line font-mono">{JSON.stringify(e).slice(1, 200)}</div>)}</div>
      )}
      {list == null && err == null && <div class="text-[12px] text-ink-dim">Pulling {props.kind === 'audit' ? 'audit' : 'message'} log…</div>}
    </div>
  )
}

function ConsentBox (props: { client: any; nodeid: string; state: any; onGranted: () => void; onRestart: () => void; onCancel: () => void; onCodeShown: () => void }) {
  const digits = ['', '', '', '', '', '']
  const [otp, setOtp] = useState<string[]>(digits)
  const [msg, setMsg] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const [pending, setPending] = useState(false)
  const [phase, setPhase] = useState<string>(props.state != null ? props.state.phase : 'checking')
  const client = props.client
  const refs = [useRef<any>(null), useRef<any>(null), useRef<any>(null), useRef<any>(null), useRef<any>(null), useRef<any>(null)]
  useEffect(() => { if (props.state != null && props.state.phase != null && props.state.phase !== phase) setPhase(props.state.phase) }, [props.state])
  useEffect(() => {
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', op: 'start' })
  }, [])
  const reply = (op: string, ok: () => void, fail: (why: string) => void) => {
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'optin' || m.op !== op) return
      off(); setPending(false)
      const good = (m.status === 200 || m.status === 201 || m.status == null) && (m.rv == null || m.rv === 0)
      if (good) ok(); else fail('Rejected by device (status ' + m.status + (m.rv != null ? ', code ' + m.rv : '') + ')')
    })
    setTimeout(() => { off(); setPending(false) }, 15000)
  }
  const send = (extra: any) => client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', ...extra })
  const setDigit = (i: number, v: string) => {
    const d = v.replace(/[^0-9]/g, '').slice(-1)
    const next = otp.slice(); next[i] = d
    setOtp(next)
    if (d !== '' && i < 5) refs[i + 1].current && refs[i + 1].current.focus()
  }
  const keyNav = (i: number, e: any) => {
    if (e.key === 'Backspace' && otp[i] === '' && i > 0) { refs[i - 1].current && refs[i - 1].current.focus() }
    if (e.key === 'ArrowLeft' && i > 0) refs[i - 1].current && refs[i - 1].current.focus()
    if (e.key === 'ArrowRight' && i < 5) refs[i + 1].current && refs[i + 1].current.focus()
  }
  const paste = (e: any) => {
    const v = (e.clipboardData || (window as any).clipboardData).getData('text').replace(/[^0-9]/g, '').slice(0, 6)
    if (v.length) { const next = otp.slice().fill(''); for (let i = 0; i < 6; i++) next[i] = v[i] != null ? v[i] : '0'; setOtp(next); refs[Math.min(v.length, 5)].current && refs[Math.min(v.length, 5)].current.focus(); e.preventDefault() }
  }
  const code = otp.join('').padEnd(6, '0')
  const card = 'absolute inset-0 flex items-center justify-center bg-panel/80'
  const inner = 'max-w-sm w-[22rem] p-6 rounded-card border border-line bg-surface grid gap-3 text-[13px]'
  const btn = 'h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
  const btn2 = 'h-[var(--input-h)] px-3 rounded-md border border-line hover:bg-hover transition-colors disabled:opacity-50'
  if (phase === 'connected') return null
  if (phase === 'checking') return <div class={card}><div class={inner}><div class="text-ink-dim">Checking consent policy…</div></div></div>
  if (phase === 'code-shown') return (
    <div class={card}>
      <div class={inner}>
        <div class="font-medium">User consent required</div>
        <div class="text-ink-dim">{`Enter the 6-digit code shown on the device's local display:`}</div>
        <div class="flex gap-1.5 justify-center" onPaste={paste}>
          {otp.map((d, i) => <input key={i} ref={refs[i]} value={d} onInput={(e: any) => setDigit(i, e.target.value)} onKeyDown={(e: any) => keyNav(i, e)} maxlength={1} inputmode="numeric" class="w-9 h-11 text-center text-[16px] rounded-md border border-line bg-panel focus:border-accent outline-none" />)}
        </div>
        <button class={btn} disabled={pending} onClick={() => {
          if (pending) return
          setPending(true); setMsg(null); setBad(false)
          send({ op: 'send', code })
          reply('send', () => { setPhase('connected'); setMsg('Code accepted'); setTimeout(() => setPhase((p: string) => (p === 'connected' ? 'code-shown' : p)), 25000) }, (why) => { setBad(true); setMsg(why) })
        }}>{pending ? 'Verifying…' : 'Connect'}</button>
        <button class={btn2} disabled={pending} onClick={() => { send({ op: 'cancel' }); reply('cancel', () => setMsg('Consent request cancelled'), () => { }) }}>Cancel request</button>
        {msg != null && <div class={bad ? 'text-bad text-[12px]' : 'text-ink-dim text-[12px]'}>{msg}</div>}
        <DiagLine />
        <button class={btn2} onClick={() => { props.onRestart(); setMsg('Reconnected — re-enter the code') }}>Reconnect session</button>
      </div>
    </div>
  )
  return (
    <div class={card}>
      <div class={inner}>
        <div class="font-medium">User consent required</div>
        <div class="text-ink-dim">This device is in CCM mode — Intel shows a one-time code on its local display before any video session is admitted. The code should appear on the device screen; if it does not, press the button.</div>
        <button class={btn} disabled={pending} onClick={() => {
          if (pending) return
          setPending(true); setMsg(null); setBad(false)
          send({ op: 'start' })
          reply('start', () => setMsg('Code request sent'), () => setMsg('Code request sent (the pending session shows it on CSME15)'))
        }}>Show code on device</button>
        <button class={btn2} disabled={pending} onClick={() => { props.onCancel(); setMsg('Session attempt cancelled — press Show code or re-enter to try again') }}>Cancel</button>
        {msg != null && <div class={bad ? 'text-bad text-[12px]' : 'text-ink-dim text-[12px]'}>{msg}</div>}
        <DiagLine />
        <button class={btn2} onClick={() => { props.onRestart(); setMsg('Reconnected — re-enter the code') }}>Reconnect session</button>
      </div>
    </div>
  )
}


function DiagLine () {
  useEffect(() => {
    const w = window as any
    if (w.__kvmerrs == null) { w.__kvmerrs = []; w.addEventListener('error', (e: any) => { if (w.__kvmerrs.length < 6) w.__kvmerrs.push(String(e.message || e.error).slice(0, 90)) }) }
    return () => { }
  }, [])
  const [s, setS] = useState('probe: idle')
  useEffect(() => {
    const iv = setInterval(() => {
      try {
        const cvs = Array.from(document.querySelectorAll('canvas')).filter((x: any) => x.offsetParent)
        let lit = '?'
        if (cvs.length) { const cv: any = cvs[cvs.length - 1]; try { const g = cv.getContext('2d'); const d = g.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4000) if (d[i] > 16) n++; lit = String(n) } catch (e) { lit = 'ctx' } }
        const red: any = (window as any).__amtredir
        const ws = red != null && red.socket != null ? ['CONN', 'OPEN', 'CLOSING', 'CLOSED'][red.socket.readyState] : (red != null ? 'nosock' : 'noredir')
        const errs = ((window as any).__kvmerrs || []).slice(-2).join(';;')
        const wd = window as any
        const red2: any = wd.__amtredir
        if (red2 != null && red2.socket != null && !(red2.socket as any).__kvmwatched) {
          (red2.socket as any).__kvmwatched = 1
          const prev = red2.socket.onclose
          ;(red2.socket as any).onclose = function (ev: any) { wd.__kvmclose = 'code:' + ev.code + (ev.reason ? ' reason:' + String(ev.reason).slice(0, 40) : ''); if (typeof prev === 'function') { try { prev.apply(this, arguments) } catch (e) { } } }
        }
        setS('canvas:' + (cvs.length ? 'on' : 'off') + ' lit:' + lit + ' relay:' + ws + ' calls:' + (wd.__kvmcalls || 0) + '/' + (wd.__kvmstarted || 0) + '/' + (wd.__kvmbail || 0) + ' w:' + (wd.__kvmsockwatch || 0) + (wd.__kvmclose ? ' closed:' + wd.__kvmclose : '') + (errs ? ' ERR:' + errs : ''))
      } catch (e) { setS('probe:err') }
    }, 2000)
    return () => clearInterval(iv)
  }, [])
  return <div class="text-ink-dim text-[10.5px] font-mono">{s}</div>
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
