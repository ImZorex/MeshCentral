// Intel AMT device panel — server-side wsman over CIRA ({action:'amt', mode:2}).
// Supports the one wired command 'Get-GeneralSettings' (meshuser.js handleAmtCommand);
// failure replies as a bare {error} frame (no action) and no-reply at all means the
// device has no CIRA connection right now.
import { useEffect, useState } from 'preact/hooks'
import { X, RefreshCw } from 'lucide-preact'
import type { McClient } from './mcclient'

export function AmtPanel(props: { client: McClient; nodeid: string; onClose: () => void }) {
  const { client, nodeid } = props
  const [fields, setFields] = useState<[string, string][] | null>(null)
  const [err, setErr] = useState<string | null>(null)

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

  return (
    <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div class="rounded-card border border-line bg-surface w-[40rem] max-h-[75vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div class="h-10 px-3 flex items-center gap-2 border-b border-line text-[13px] shrink-0">
          <span class="font-medium">Intel AMT — general settings (wsman over CIRA)</span>
          <button class="ml-auto p-1 rounded hover:bg-hover" title="Refresh" onClick={load}><RefreshCw size={14} /></button>
          <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><X size={15} /></button>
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
