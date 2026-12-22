// Windows/agent services manager over the control socket 'msg' verbs (legacy parity:
// default.handlebars showServiceWaitDialog / showServiceDetailsDialogEx, agent meshcore.js:1622-1655).
// Reply payload is a JSON-encoded STRING: [{name, display_name?, status:{state:string, start_type?...}}]
import { useEffect, useMemo, useState } from 'preact/hooks'
import { X, RefreshCw } from 'lucide-preact'
import type { McClient } from './mcclient'

type Svc = { name: string; display_name?: string; description?: string; serviceType?: string; status?: { state?: string; start_type?: string } }

export function ServicesPanel(props: { client: McClient; nodeid: string; toast: (s: string) => void; onClose: () => void }) {
  const { client, nodeid, toast } = props
  const [svcs, setSvcs] = useState<Svc[] | null>(null)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  function load() {
    setBusy('load')
    const off = client.on('msg', (m: any) => {
      if (m.type === 'services' && m.nodeid === nodeid) {
        let arr: any = null
        try { arr = JSON.parse(m.value) } catch { /* malformed */ }
        setSvcs(Array.isArray(arr) ? arr.filter((x: any) => x && typeof x == 'object') : [])
        setBusy(null); off()
      }
    })
    const t = setTimeout(() => { off(); setBusy(null); toast('No services reply from agent') }, 20000)
    client.send({ action: 'msg', type: 'services', nodeid })
    return () => { off(); clearTimeout(t) }
  }
  useEffect(() => { return load() }, [nodeid])

  function act(s: Svc, type: string) {
    setBusy(s.name)
    client.send({ action: 'msg', type, nodeid, serviceName: s.name })
    toast(type.replace('service', '') + ' sent to ' + s.name)
    setTimeout(() => { setBusy(null); load() }, 2500)
  }

  const stateOf = (s: Svc) => (typeof s.status == 'string' ? s.status : (s.status?.state ?? (s as any).state ?? '?'))
  const startOf = (s: Svc) => (s.status?.start_type ?? (s as any).start_type ?? (s as any).startup ?? '')
  const shown = useMemo(() => (svcs ?? []).filter(s =>
    !filter || s.name.toLowerCase().includes(filter.toLowerCase()) || (s.display_name ?? '').toLowerCase().includes(filter.toLowerCase())
      || stateOf(s).toLowerCase().includes(filter.toLowerCase())), [svcs, filter])

  return (
    <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div class="rounded-card border border-line bg-surface w-[56rem] max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div class="h-10 px-3 flex items-center gap-2 border-b border-line text-[13px] shrink-0">
          <span class="font-medium">Services</span>
          <input value={filter} onInput={(e) => setFilter((e.target as HTMLInputElement).value)} placeholder="Filter…"
            class="ml-2 w-52 h-7 px-2 rounded-md bg-raised border border-line text-[12px] focus:outline-none focus:border-accent" />
          <span class="text-[11px] text-ink-dim tabular-nums">{shown.length} / {(svcs ?? []).length}</span>
          <button class="ml-auto p-1 rounded hover:bg-hover" title="Refresh" onClick={load}><RefreshCw size={14} /></button>
          <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><X size={15} /></button>
        </div>
        <div class="flex-1 min-h-0 overflow-auto">
          {svcs == null ? <div class="p-4 text-[13px] text-ink-dim">Requesting service list from the agent…</div> : (
            <table class="w-full text-[12px]">
              <thead class="sticky top-0 bg-surface"><tr class="border-b border-line text-left text-ink-dim">
                <th class="pl-3 py-1.5 font-medium">Name</th><th class="px-3 font-medium">Display</th><th class="px-3 font-medium">State</th><th class="px-3 font-medium">Start</th><th class="pr-3 py-1.5 text-right font-medium">Actions</th>
              </tr></thead>
              <tbody>
                {shown.map(s => (
                  <tr key={s.name} class="border-b border-line/40 hover:bg-hover">
                    <td class="pl-3 py-1 font-medium">{s.name}</td>
                    <td class="px-3 max-w-[16rem] truncate" title={s.display_name ?? s.description}>{s.display_name ?? s.description ?? ''}</td>
                    <td class="px-3"><span class={/running|started/i.test(stateOf(s)) ? 'text-ok' : /stop|inactive/i.test(stateOf(s)) ? 'text-ink-dim' : ''}>{stateOf(s) === '?' ? '' : stateOf(s)}</span></td>
                    <td class="px-3 text-ink-dim">{startOf(s) || (s.serviceType ?? '')}</td>
                    <td class="pr-3 py-1 text-right whitespace-nowrap">
                      <button disabled={busy !== null} onClick={() => act(s, 'serviceStart')} class="px-1.5 rounded hover:bg-raised disabled:opacity-30">Start</button>
                      <button disabled={busy !== null} onClick={() => act(s, 'serviceRestart')} class="px-1.5 rounded hover:bg-raised disabled:opacity-30">Restart</button>
                      <button disabled={busy !== null} onClick={() => act(s, 'serviceStop')} class="px-1.5 rounded hover:bg-raised text-bad disabled:opacity-30">Stop</button>
                    </td>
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
