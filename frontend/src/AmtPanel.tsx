// Intel AMT device panel — server-side wsman over CIRA ({action:'amt', mode:2}).
// Supports the one wired command 'Get-GeneralSettings' (meshuser.js handleAmtCommand);
// failure replies as a bare {error} frame (no action) and no-reply at all means the
// device has no CIRA connection right now.
import { useEffect, useState } from 'preact/hooks'
import { X, RefreshCw, ShieldCheck, Trash2 } from 'lucide-preact'
import type { McClient } from './mcclient'

export function AmtPanel(props: { client: McClient; nodeid: string; toast: (s: string) => void; amtflags?: number; onClose: () => void }) {
  const { client, nodeid, toast } = props
  const [fields, setFields] = useState<[string, string][] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDecom, setConfirmDecom] = useState(false)
  const [opBusy, setOpBusy] = useState(false)

  function load() {
    setFields(null); setErr(null)
    const offA = client.on('amt', (m: any) => {
      if (m.nodeid === nodeid && m.command === 'Get-GeneralSettings') {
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
      if (m.error != null) { setErr(typeof m.error === 'string' ? m.error : JSON.stringify(m.error)); offA(); offE() }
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
    <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div class="rounded-card border border-line bg-surface w-[40rem] max-h-[75vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div class="h-10 px-3 flex items-center gap-2 border-b border-line text-[13px] shrink-0">
          <span class="font-medium">Intel AMT — general settings (wsman over CIRA)</span>
          <button class="ml-auto p-1 rounded hover:bg-hover" title="Refresh" onClick={load}><RefreshCw size={14} /></button>
          <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><X size={15} /></button>
        </div>
        <div class="border-t border-line px-3 py-2 flex items-center gap-2 shrink-0">
          <span class="text-[11px] uppercase tracking-wide text-ink-dim mr-auto">AMT operations</span>
          {(props.amtflags != null) && ((props.amtflags & 2) != 0) && (
            <button disabled={opBusy} onClick={() => sendOp('upgradetoacm')} title="Upgrade this CCM device to Admin Control Mode using a signed UpgradeClientToAdmin (keeps settings)"
              class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] hover:bg-raised disabled:opacity-40"><ShieldCheck size={13} /> Upgrade to ACM</button>
          )}
          {!confirmDecom
            ? <button disabled={opBusy} onClick={() => setConfirmDecom(true)} title="Unprovision Intel AMT on this device"
                class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] text-bad hover:bg-raised disabled:opacity-40"><Trash2 size={13} /> Decommission…</button>
            : <button disabled={opBusy} onClick={() => sendOp('decommission')} title="Send the decommission now"
                class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] bg-bad/20 text-bad hover:bg-bad/30 disabled:opacity-40"><Trash2 size={13} /> Confirm decommission</button>}
        </div>
        <div class="flex-1 min-h-0 overflow-auto p-3">
          {err != null ? <div class="text-[13px] text-warn">{err}</div> :
            fields == null ? <div class="text-[13px] text-ink-dim">Querying device…</div> : (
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
            )}
        </div>
      </div>
    </div>
  )
}
