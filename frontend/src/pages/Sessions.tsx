import { useEffect, useState } from 'preact/hooks'
import { Activity, RefreshCw, LogOut } from 'lucide-preact'
import type { Portal } from './Devices'
import type { McUser } from './Users'
import { Card, btnGhost } from '../ui'

// P3c: live user-session view (who is connected to the console right now) + kick.
// Data: meshuser 'activesessions' (admin-gated); kick: 'kicksession'.
export function SessionsPage(props: { portal: Portal; users: McUser[] }) {
  const { client, toast } = props.portal
  const [rows, setRows] = useState<any[]>([])
  const [loaded, setLoaded] = useState(false)

  function load() { client?.send({ action: 'activesessions' }) }
  useEffect(() => {
    if (!client) return
    const off = client.on('activesessions', (m: any) => { if (Array.isArray(m.sessions)) { setRows(m.sessions); setLoaded(true) } })
    load()
    const t = setInterval(load, 10000)
    return () => { off(); clearInterval(t) }
  }, [client])

  function kick(sessionid: string) {
    if (!client) return
    client.send({ action: 'kicksession', sessionid })
    toast('Session kick dispatched')
    setTimeout(load, 500)
  }

  const nameOf = (uid: string | null) => {
    if (uid == null) return '—'
    const u = props.users.find(x => x.id.toLowerCase() === uid.toLowerCase())
    return u ? u.name : uid
  }
  const dt = (ms: number | null) => ms == null ? '—' : new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <Card title="Active user sessions" icon={<Activity size={14} class="text-accent-hi" />}>
        <div class="grid gap-2">
          <div class="flex items-center gap-2">
            <button onClick={load} class={btnGhost + ' inline-flex items-center gap-1.5'}><RefreshCw size={13} /> Refresh</button>
            <span class="text-[12px] text-ink-dim">{rows.length} live session(s) — auto-refreshes every 10 s</span>
          </div>
          {loaded && rows.length === 0 && <div class="text-[13px] text-ink-dim">No console sessions are connected right now.</div>}
          {rows.length > 0 && (
            <table class="text-[13px] w-full">
              <thead><tr class="text-left text-[12px] text-ink-dim border-b border-line">
                <th class="px-2 py-1 font-medium">User</th><th class="px-2 py-1 font-medium">Address</th>
                <th class="px-2 py-1 font-medium">Connected</th><th class="px-2 py-1 font-medium">Client</th><th />
              </tr></thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.sessionid} class="border-b border-line/40">
                    <td class="px-2 py-1">{nameOf(r.userid)}</td>
                    <td class="px-2 py-1 font-mono text-[12px] text-ink-dim">{r.ip ?? '—'}</td>
                    <td class="px-2 py-1 text-[12px] text-ink-dim">{dt(r.created)}</td>
                    <td class="px-2 py-1 text-[12px] text-ink-dim truncate max-w-[220px]" title={r.agent ?? ''}>{r.agent ?? '—'}</td>
                    <td class="px-2 py-1 text-right">
                      <button onClick={() => kick(r.sessionid)} class="h-6 px-2 rounded-md border border-bad/50 text-bad hover:bg-bad/10 text-[12px] inline-flex items-center gap-1"><LogOut size={12} />Kick</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div class="text-[11px] text-ink-dim">Sessions here are console (control-socket) connections; agent CIRA links appear on the Devices page connection state.</div>
        </div>
      </Card>
    </div>
  )
}
