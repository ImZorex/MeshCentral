// Intel AMT device panel — server-side wsman over CIRA ({action:'amt', mode:2}).
// Supports the one wired command 'Get-GeneralSettings' (meshuser.js handleAmtCommand);
// failure replies as a bare {error} frame (no action) and no-reply at all means the
// device has no CIRA connection right now.
import { useEffect, useState } from 'preact/hooks'
import { RefreshCw, ShieldCheck, Trash2, Cpu  } from 'lucide-preact'
import { FloatingWindow } from './FloatingWindow'
import type { McClient } from './mcclient'

export function AmtPanel(props: { client: McClient; nodeid: string; devname?: string; toast: (s: string) => void; amtflags?: number; onClose: () => void }) {
  const { client, nodeid, toast } = props
  const [fields, setFields] = useState<[string, string][] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDecom, setConfirmDecom] = useState(false)
  const [opBusy, setOpBusy] = useState(false)
  const [tab, setTab] = useState<'status' | 'console'>('status')
  // The device's own Intel AMT web console, reverse-proxied server-side over the
  // MeshAgent tunnel (meshamtui.js -> /amtui.ashx). Needs Domains.<d>.ipkvm = true
  // and a live agent on the device (the agent is the TCP tunnel endpoint).
  const nid = props.nodeid.includes('/') ? props.nodeid.split('/').pop() : props.nodeid

  function load() {
    setFields(null); setErr(null)
    const offA = client.on('amt', (m: any) => {
      if (m.nodeid === nodeid && m.command === 'Get-GeneralSettings') {
        clearTimeout(t); offA(); offE()
        if (m.error != null) { setErr(String(m.error)); return }
        const gs = m.value?.AMT_GeneralSettings ?? m.value ?? {}
        const flat: [string, string][] = []
        const walk = (o: any, pre: string) => {
          for (const k of Object.keys(o ?? {})) {
            const v = o[k]
            if (v !== null && typeof v === 'object') walk(v, pre ? pre + '.' + k : k)
            else if (v !== undefined) flat.push([pre ? pre + '.' + k : k, String(v)])
          }
        }
        walk(gs, '')
        setFields(flat); offA(); offE()
      }
    })
    const offE = client.on('*', (m: any) => {
      if (m.error != null) { clearTimeout(t); offA(); offE(); setErr(typeof m.error === 'string' ? m.error : JSON.stringify(m.error)) }
    })
    const t = setTimeout(() => { offA(); offE(); setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection (wake it or check its CIRA profile).') }, 12000)
    client.send({ action: 'amt', nodeid, mode: 2, command: 'Get-GeneralSettings' })
    return () => { offA(); offE(); clearTimeout(t) }
  }
  useEffect(() => load(), [nodeid])

  function sendOp(op: 'decommission' | 'upgradetoacm') {
    if (opBusy) return
    setOpBusy(true); setConfirmDecom(false)
    const done = (msg: string) => { setOpBusy(false); toast(msg); setTimeout(() => toast(''), 5000) }
    const off = client.on('amtoperation', (m: any) => {
      if (m.responseid !== 'amtop' || m.nodeid !== nodeid) return
      off(); clearTimeout(t)
      done(m.result === 'ok' ? (op === 'decommission' ? 'Decommission dispatched — device state will update shortly' : 'Upgrade dispatched — device state will update shortly')
        : m.result === 'notconnected' ? 'No live Intel AMT connection — wake the device or open it via its agent first'
        : m.result === 'denied' ? 'Not allowed: this operation needs device-group admin or reset rights'
        : 'Device not found')
    })
    const t = setTimeout(() => { off(); done('No reply from server') }, 12000)
    client.send({ action: 'amtoperation', nodeid, op, responseid: 'amtop' })
  }

  return (
    <FloatingWindow devName={props.devname ?? props.nodeid.slice(-8)} icon={Cpu} tool="intel amt" onClose={props.onClose} width="40rem" height="75vh"
      header={<button class="p-1 rounded hover:bg-hover" title="Refresh" onClick={load}><RefreshCw size={14} /></button>}>
        <div class="border-t border-line px-3 py-2 flex items-center gap-2 shrink-0">
          <div class="flex rounded-md border border-line overflow-hidden mr-auto">
            <button onClick={() => setTab('status')} class={"px-2.5 py-1 text-[11px] " + (tab === 'status' ? 'bg-raised text-ink' : 'text-ink-dim hover:bg-hover')}>Status</button>
            <button onClick={() => setTab('console')} class={"px-2.5 py-1 text-[11px] border-l border-line " + (tab === 'console' ? 'bg-raised text-ink' : 'text-ink-dim hover:bg-hover')} title="The device's own Intel AMT web console, proxied over the agent tunnel">Console</button>
          </div>
          {tab === 'status' && <>
          {(props.amtflags != null) && ((props.amtflags & 2) != 0) && (
            <button disabled={opBusy} onClick={() => sendOp('upgradetoacm')} title="Upgrade this CCM device to Admin Control Mode using a signed UpgradeClientToAdmin (keeps settings)"
              class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] hover:bg-raised disabled:opacity-40"><ShieldCheck size={13} /> Upgrade to ACM</button>
          )}
          {!confirmDecom
            ? <button disabled={opBusy} onClick={() => setConfirmDecom(true)} title="Unprovision Intel AMT on this device"
                class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] text-bad hover:bg-raised disabled:opacity-40"><Trash2 size={13} /> Decommission…</button>
            : <button disabled={opBusy} onClick={() => sendOp('decommission')} title="Send the decommission now"
                class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] bg-bad/20 text-bad hover:bg-bad/30 disabled:opacity-40"><Trash2 size={13} /> Confirm decommission</button>}
          </>}
        </div>
        {tab === 'console' ? (
          <iframe title="Intel AMT Console" src={'/amtui.ashx/' + nid + '/index.htm'} class="flex-1 min-h-0 w-full border-0 bg-white" />
        ) : (
        <div class="flex-1 min-h-0 overflow-auto p-3">
          {fields != null ? (
            <table class="w-full text-[12px]">
              <tbody>
                {fields.map(([k, v]) => (
                  <tr key={k} class="border-b border-line/40">
                    <td class="py-1 pr-3 text-ink-dim whitespace-nowrap align-top">{k}</td>
                    <td class="py-1 font-mono break-all">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : err != null ? <div class="text-[13px] text-warn">{err}</div> : (
            <div class="text-[13px] text-ink-dim">Querying device…</div>
          )}

        </div>
        )}
    </FloatingWindow>
  )
}
