import { useEffect, useMemo, useState } from 'preact/hooks'
import { RefreshCw, ChevronLeft, ChevronRight } from 'lucide-preact'
import type { Portal } from './Devices'
import { useSort, SortHeader } from '../sort'

const PAGE_SIZES = [50, 100, 150, 200]

export function EventsPage(props: { portal: Portal }) {
  const { client } = props.portal
  const [events, setEvents] = useState<any[] | null>(null)
  const [load, setLoad] = useState(0)
  const [actionF, setActionF] = useState('')
  const [userF, setUserF] = useState('')
  const [fromD, setFromD] = useState('')
  const [toD, setToD] = useState('')
  const [perPage, setPerPage] = useState(50)
  const [page, setPage] = useState(0)

  useEffect(() => {
    if (!client) return
    setEvents(null)
    const off = client.on('events', (m: any) => { if (m.tag === 'spa-ev' && !m.nodeid) { setEvents(m.events ?? []); off() } })
    client.send({ action: 'events', tag: 'spa-ev' })
    setTimeout(() => off(), 10000)
    return () => off()
  }, [client, load])

  const ts = (e: any): number => (e.time ? +new Date(e.time) : e.x ? +new Date(e.x) : 0)
  const uname = (e: any) => (e.userid ? String(e.userid).split('/').pop() : e.username || '')

  const actions = useMemo(() => Array.from(new Set((events ?? []).map(e => e.action).filter(Boolean))).sort() as string[], [events])
  const filtered = useMemo(() => (events ?? []).filter(e =>
    (!actionF || e.action === actionF) &&
    (!userF || uname(e).toLowerCase().includes(userF.toLowerCase())) &&
    (!fromD || ts(e) >= +new Date(fromD)) &&
    (!toD || ts(e) <= +new Date(toD) + 86399000)
  ), [events, actionF, userF, fromD, toD])

  const su = useSort(filtered, {
    time: ts, action: (e: any) => e.action ?? '', event: (e: any) => e.msg ?? '', user: uname,
  }, 'time')
  // newest first by default
  const ordered = su.state.key === 'time' && su.state.dir === 1 ? [...su.sorted].reverse() : su.sorted
  const pages = Math.max(1, Math.ceil(ordered.length / perPage))
  const cur = Math.min(page, pages - 1)
  const slice = ordered.slice(cur * perPage, cur * perPage + perPage)

  const tone = (a: string) =>
    ['authfailed', 'failedaccess', 'disconnected', 'error'].includes(a) ? 'text-bad' :
    ['connected', 'loginsuccess', 'addedited'].includes(a) ? 'text-ok' : 'text-ink-dim'

  const sel = 'h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink'

  return (
    <div class="grid gap-3">
      <div class="flex flex-wrap items-end gap-2">
        <label class="grid gap-1 text-[12px] text-ink-dim">Action
          <select class={sel} value={actionF} onChange={(e) => { setActionF((e.target as HTMLSelectElement).value); setPage(0) }}>
            <option value="">all actions</option>
            {actions.map(a => <option value={a}>{a}</option>)}
          </select>
        </label>
        <label class="grid gap-1 text-[12px] text-ink-dim">Username
          <input class={sel} placeholder="filter user…" value={userF} onInput={(e) => { setUserF((e.target as HTMLInputElement).value); setPage(0) }} />
        </label>
        <label class="grid gap-1 text-[12px] text-ink-dim">From
          <input type="date" class={sel} value={fromD} onInput={(e) => { setFromD((e.target as HTMLInputElement).value); setPage(0) }} />
        </label>
        <label class="grid gap-1 text-[12px] text-ink-dim">To
          <input type="date" class={sel} value={toD} onInput={(e) => { setToD((e.target as HTMLInputElement).value); setPage(0) }} />
        </label>
        <button onClick={() => setLoad(x => x + 1)} class="ml-auto h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover flex items-center gap-1.5 self-end"><RefreshCw size={13} /> Refresh</button>
      </div>

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        {events == null && <div class="p-4 text-[13px] text-ink-dim">Loading audit trail…</div>}
        {events && (
          <table class="w-full text-[12px]">
            <thead><tr class="text-ink-dim text-left border-b border-line">
              <SortHeader u={su} col="time" label="Time" cls="w-44 h-[var(--row-h)]" />
              <SortHeader u={su} col="action" label="Action" cls="w-36" />
              <SortHeader u={su} col="event" label="Event" />
              <SortHeader u={su} col="user" label="User" cls="w-36" />
            </tr></thead>
            <tbody>
              {slice.length === 0 && <tr><td colspan={4} class="p-6 text-center text-ink-dim">No events match the filters.</td></tr>}
              {slice.map((e, i) => (
                <tr key={cur * perPage + i} class="border-b border-line/40 last:border-0 hover:bg-hover">
                  <td class="px-3 py-1 text-ink-dim whitespace-nowrap">{ts(e) ? new Date(ts(e)).toLocaleString() : '—'}</td>
                  <td class={`px-3 py-1 font-mono ${tone(e.action)}`}>{e.action ?? '—'}</td>
                  <td class="px-3 py-1 text-ink-soft">{(e.msg ?? JSON.stringify(e).slice(0, 120))}</td>
                  <td class="px-3 py-1 text-ink-dim">{uname(e) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {events && (
        <div class="flex items-center gap-3 text-[13px] text-ink-dim">
          <span>{ordered.length.toLocaleString()} events</span>
          <label class="flex items-center gap-1.5">rows/page
            <select class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px] text-ink" value={perPage}
              onChange={(e) => { setPerPage(parseInt((e.target as HTMLSelectElement).value)); setPage(0) }}>
              {PAGE_SIZES.map(n => <option value={n}>{n}</option>)}
            </select>
          </label>
          <span class="ml-auto flex items-center gap-2">
            <button disabled={cur === 0} onClick={() => setPage(cur - 1)} class="p-1.5 rounded-md border border-line hover:bg-hover disabled:opacity-30"><ChevronLeft size={14} /></button>
            <span>page {cur + 1} / {pages}</span>
            <button disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} class="p-1.5 rounded-md border border-line hover:bg-hover disabled:opacity-30"><ChevronRight size={14} /></button>
          </span>
        </div>
      )}
    </div>
  )
}
