import { useEffect, useState } from 'preact/hooks'
import { RefreshCw, ChevronLeft, ChevronRight } from 'lucide-preact'
import type { Portal } from './Devices'
import type { McUser } from './Users'
import { useSort, SortHeader } from '../sort'

const PAGE_SIZES = [50, 100, 150, 200]
// Known audit vocabulary; the server now filters any action string, these cover the shipped set.
const ACTIONS = ['accountchange', 'accountcreate', 'addnode', 'agentlog', 'authfail', 'changenode',
  'connected', 'coredump', 'deviceupdate', 'disconnected', 'error', 'failedaccess', 'files',
  'loginsuccess', 'logout', 'manual', 'meshchange', 'removedevice', 'removenode', 'relaylog',
  'runcommands', 'shell', 'started', 'toast']

export function EventsPage(props: { portal: Portal; users: McUser[] }) {
  const { client } = props.portal
  const [rows, setRows] = useState<any[] | null>(null)
  const [total, setTotal] = useState(0)
  const [load, setLoad] = useState(0)
  const [actionF, setActionF] = useState('')
  const [userF, setUserF] = useState('')      // exact userid — server-side filter column
  const [fromD, setFromD] = useState('')
  const [toD, setToD] = useState('')
  const [perPage, setPerPage] = useState(50)
  const [page, setPage] = useState(0)

  // True archived-event paging: one server query per page (SQL LIMIT/OFFSET + COUNT).
  useEffect(() => {
    if (!client) return
    setRows(null)
    const req: any = { action: 'events', tag: 'spa-ev', skip: page * perPage, limit: perPage }
    if (actionF) req.filter = actionF
    if (userF) req.userfilter = userF
    if (fromD) req.from = fromD
    if (toD) req.to = new Date(+new Date(toD) + 86399000).toISOString() // day-inclusive
    const off = client.on('events', (m: any) => {
      if (m.tag === 'spa-ev' && !m.nodeid && !m.userid && m.events) { setRows(m.events); setTotal(m.totalcount ?? m.events.length); off() }
    })
    client.send(req)
    setTimeout(() => off(), 10000)
    return () => off()
  }, [client, load, page, perPage, actionF, userF, fromD, toD])

  const ts = (e: any): number => (e.time ? +new Date(e.time) : e.x ? +new Date(e.x) : 0)
  const uname = (e: any) => (e.userid ? String(e.userid).split('/').pop() : (e.username || ''))

  // header sorts apply within the fetched page; time accessor negated so default asc == newest first
  const su = useSort(rows ?? [], {
    time: (e: any) => -ts(e), action: (e: any) => e.action ?? '', event: (e: any) => e.msg ?? '', user: uname,
  }, 'time')
  const pages = Math.max(1, Math.ceil(total / perPage))
  const cur = Math.min(page, pages - 1)

  const tone = (a: string) =>
    ['authfailed', 'authfail', 'failedaccess', 'disconnected', 'error'].includes(a) ? 'text-bad' :
    ['connected', 'loginsuccess', 'addedited'].includes(a) ? 'text-ok' : 'text-ink-dim'

  const sel = 'h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink'

  return (
    <div class="grid gap-3">
      <div class="flex flex-wrap items-end gap-2">
        <label class="grid gap-1 text-[12px] text-ink-dim">Action
          <select class={sel} value={actionF} onChange={(e) => { setActionF((e.target as HTMLSelectElement).value); setPage(0) }}>
            <option value="">all actions</option>
            {ACTIONS.map(a => <option value={a}>{a}</option>)}
          </select>
        </label>
        <label class="grid gap-1 text-[12px] text-ink-dim">User
          <select class={sel} value={userF} onChange={(e) => { setUserF((e.target as HTMLSelectElement).value); setPage(0) }}>
            <option value="">all users</option>
            {props.users.map(u => <option value={u.id}>{u.name}</option>)}
          </select>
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
        {rows == null && <div class="p-4 text-[13px] text-ink-dim">Loading archived events…</div>}
        {rows && (
          <table class="w-full text-[12px]">
            <thead><tr class="text-ink-dim text-left border-b border-line">
              <SortHeader u={su} col="time" label="Time" cls="w-44 h-[var(--row-h)]" />
              <SortHeader u={su} col="action" label="Action" cls="w-36" />
              <SortHeader u={su} col="event" label="Event" />
              <SortHeader u={su} col="user" label="User" cls="w-36" />
            </tr></thead>
            <tbody>
              {su.sorted.length === 0 && <tr><td colspan={4} class="p-6 text-center text-ink-dim">No events match the filters.</td></tr>}
              {su.sorted.map((e, i) => (
                <tr key={i} class="h-[var(--row-h)] border-b border-line/40 last:border-0 hover:bg-hover">
                  <td class="px-3 py-1 text-ink-dim whitespace-nowrap">{ts(e) ? new Date(ts(e)).toLocaleString() : '—'}</td>
                  <td class={`px-3 py-1 font-mono ${tone(e.action)}`}>{e.action ?? '—'}</td>
                  <td class="px-3 py-1 text-ink-soft max-w-0"><div class="truncate" title={(e.msg ?? JSON.stringify(e))}>{(e.msg ?? JSON.stringify(e).slice(0, 120))}</div></td>
                  <td class="px-3 py-1 text-ink-dim">{uname(e) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rows && (
        <div class="flex items-center gap-3 text-[13px] text-ink-dim">
          <span>{total.toLocaleString()} archived events</span>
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
