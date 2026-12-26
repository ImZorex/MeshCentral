// AmtConsole — MeshCommander-style Intel AMT console (P0 spike).
// Left sidebar menu per Lawrence; KVM streams over the existing server-side
// webrelay.ashx?p=2 CIRA relay (no new server surface); other wsman panes land in phase 2.
import { useEffect, useRef, useState } from 'preact/hooks'
import { FloatingWindow } from './FloatingWindow'
import { Cpu, Radio } from 'lucide-preact'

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

let libsLoading: Promise<void> | null = null
function loadRedirLibs (): Promise<void> {
  if (libsLoading != null) return libsLoading
  const one = (src: string) => new Promise<void>((res, rej) => {
    if (document.querySelector('script[src="' + src + '"]') != null) { res(); return }
    const s = document.createElement('script')
    s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('load ' + src))
    document.head.appendChild(s)
  })
  libsLoading = Promise.all([one('/scripts/amt-desktop-0.0.2.js'), one('/scripts/amt-redir-ws-0.1.0.js')]).then(() => { })
  return libsLoading
}

interface Props { client: any; nodeid: string; amtflags?: number; toast?: (m: string) => void; onClose: () => void }

export function AmtConsole (props: Props) {
  const [pane, setPane] = useState<Pane>('status')
  const [fields, setFields] = useState<[string, string][] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const deskRef = useRef<HTMLDivElement | null>(null)
  const redirRef = useRef<any>(null)
  const seq = useRef(0)
  const client = props.client

  function loadStatus () {
    setFields(null); setErr(null)
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'Get-GeneralSettings') return
      clearTimeout(t); off()
      if (m.error != null) { setErr(String(m.error)); return }
      const gs = (m.value != null ? (m.value.AMT_GeneralSettings != null ? m.value.AMT_GeneralSettings : m.value) : {})
      setFields(Object.keys(gs).filter((k: string) => typeof gs[k] !== 'object' || gs[k] == null).map((k: string) => [k, String(gs[k])] as [string, string]))
    })
    const t = setTimeout(() => { off(); setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection') }, 15000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'Get-GeneralSettings' })
  }

  useEffect(() => { if (pane === 'status') loadStatus(); return () => stopStream() }, [pane, props.nodeid])

  function stopStream () {
    try { if (redirRef.current != null) redirRef.current.Stop() } catch (e) { }
    redirRef.current = null
  }

  function startKvm () {
    const host = deskRef.current
    if (host == null) return
    const id = 'amt-desk-' + (++seq.current)
    host.innerHTML = '<div id="' + id + '" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#000;overflow:hidden"></div>'
    loadRedirLibs().then(() => {
      const w = window as any
      if (w.CreateAmtRedirect == null || w.CreateAmtRemoteDesktop == null) { setErr('Redirection modules failed to load'); return }
      stopStream()
      // user='*' asks the SERVER to inject AMT credentials (webrelay serverauth=1) — none reach the browser
      redirRef.current = w.CreateAmtRedirect(w.CreateAmtRemoteDesktop(id, document.getElementById(id)), '')
      redirRef.current.Start(props.nodeid, 16994, '*', null, 0)
    }).catch((e: any) => setErr(String(e)))
  }

  useEffect(() => { if (pane === 'kvm') setTimeout(startKvm, 60) }, [pane])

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
        <div class="flex items-center gap-1 mr-auto text-[11px] text-ink-dim"><Radio size={13} />{props.nodeid.slice(-8)}</div>
        <button onClick={() => op('upgradetoacm')} class="px-2 py-1 rounded border border-line hover:bg-hover text-[11px]">Upgrade to ACM</button>
        <button onClick={() => op('decommission')} class="px-2 py-1 rounded border border-line hover:bg-hover text-[11px] ml-1">Decommission…</button>
      </>}>
      <div class="flex h-full min-h-0">
        <div class="w-48 shrink-0 border-r border-line overflow-y-auto py-1">
          {MENU.map(([k, label]) => (
            <button onClick={() => setPane(k)}
              class={'block w-full text-left px-3 py-1.5 text-[11.5px] ' + (pane === k ? 'bg-raised text-ink font-medium' : 'text-ink-dim hover:bg-hover')}>
              {label}
            </button>
          ))}
        </div>
        <div class="flex-1 min-w-0 min-h-0 relative">
          {pane === 'status' && (
            <div class="h-full overflow-auto p-3">
              {err != null && <div class="text-[12px] text-warn mb-2">{err}</div>}
              {fields != null && (
                <table class="w-full text-[11.5px]">
                  <tbody>
                    {fields.map(([k, v]) => (
                      <tr key={k}><td class="py-0.5 pr-3 text-ink-dim align-top whitespace-nowrap">{k}</td><td class="py-0.5 font-mono">{v}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              {fields == null && err == null && <div class="text-[12px] text-ink-dim"><Cpu size={14} /> Reading AMT GeneralSettings…</div>}
            </div>
          )}
          {pane === 'kvm' && <div ref={deskRef} class="absolute inset-0 bg-black" />}
          {pane === 'sol' && <Placeholder label="Serial over LAN" />}
          {pane === 'hw' && <Placeholder label="Hardware Information" />}
          {pane === 'evlog' && <Placeholder label="Event Log" />}
          {pane === 'audit' && <Placeholder label="Audit Log" />}
          {pane === 'net' && <Placeholder label="Network / Internet / Security Settings" />}
          {pane === 'presence' && <Placeholder label="Agent Presence" />}
          {pane === 'users' && <Placeholder label="User Accounts" />}
          {pane === 'subs' && <Placeholder label="Subscriptions" />}
          {pane === 'alarms' && <Placeholder label="Wake Alarms" />}
          {pane === 'wsman' && <Placeholder label="WSMAN Browser" />}
        </div>
      </div>
    </FloatingWindow>
  )
}

function Placeholder (props: { label: string }) {
  return <div class="h-full flex items-center justify-center text-[12px] text-ink-dim">{props.label} — arriving in phase 2</div>
}
