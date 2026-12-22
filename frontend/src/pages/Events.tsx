import { useEffect, useState } from 'preact/hooks'
import { RefreshCw } from 'lucide-preact'
import type { Portal } from './Devices'

export function EventsPage(props: { portal: Portal }) {
  const { client } = props.portal
  const [events, setEvents] = useState<any[] | null>(null)
  const [load, setLoad] = useState(0)

  useEffect(() => {
    if (!client) return
    setEvents(null)
    const off = client.on('events', (m: any) => { if (m.tag === 'spa-ev' && !m.nodeid) { setEvents(m.events ?? []); off() } })
    client.send({ action: 'events', tag: 'spa-ev' })
    setTimeout(() => off(), 10000)
    return () => off()
  }, [client, load])

  const tone = (a: string) =>
    ['authfailed', 'failedaccess', 'disconnected', 'error'].includes(a) ? 'text-bad' :
    ['connected', 'loginsuccess', 'addedited'].includes(a) ? 'text-ok' : 'text-ink-dim'

  return (
    <div class="grid gap-3">
      <div class="flex justify-end">
        <button onClick={() => setLoad(x => x + 1)} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover flex items-center gap-1.5"><RefreshCw size={13} /> Refresh</button>
      </div>
      <div class="rounded-card border border-line bg-surface overflow-hidden">
        {events == null && <div class="p-4 text-[13px] text-ink-dim">Loading audit trail…</div>}
        {events && (
          <table class="w-full text-[12px]">
            <thead><tr class="text-ink-dim text-left border-b border-line">
              <th class="px-3 font-medium h-[var(--row-h)] w-44">Time</th><th class="px-3 font-medium w-36">Action</th><th class="px-3 font-medium">Event</th><th class="px-3 font-medium w-36">User</th>
            </tr></thead>
            <tbody>
              {events.map((e, i) => (
                <tr key={i} class="border-b border-line/40 last:border-0 hover:bg-hover">
                  <td class="px-3 py-1 text-ink-dim whitespace-nowrap">{e.time ? new Date(e.time).toLocaleString() : e.x ? new Date(e.x).toLocaleString() : '—'}</td>
                  <td class={`px-3 py-1 font-mono ${tone(e.action)}`}>{e.action ?? '—'}</td>
                  <td class="px-3 py-1 text-ink-soft">{(e.msg ?? JSON.stringify(e).slice(0, 120))}</td>
                  <td class="px-3 py-1 text-ink-dim">{e.userid ? e.userid.split('/').pop() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
