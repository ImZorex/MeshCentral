import { useEffect, useState } from 'preact/hooks'
import { Server as ServerIcon } from 'lucide-preact'
import type { Portal } from './Devices'

// Read-only server state. All configuration editing lives on the Settings page.
export function ServerPage(props: { portal: Portal; serverinfo: any }) {
  const { client } = props.portal
  const [stats, setStats] = useState<any>(null)
  const [ver, setVer] = useState<string | null>(null)
  const [sinfo, setSinfo] = useState<any>(null)
  const [policy, setPolicy] = useState<any>(null)

  useEffect(() => {
    fetch('/loginpolicy', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setPolicy).catch(() => { })
    if (!client) return
    const offV = client.on('serverversion', (m: any) => { if (m.tags) setVer(m.tags.current ?? null) })
    client.send({ action: 'serverversion' })
    const offS = client.on('serverinfo', (m: any) => setSinfo(m.serverinfo ?? null))
    const offT = client.on('serverstats', (m: any) => setStats(m))
    client.send({ action: 'serverstats', interval: 5000 })
    return () => { offS(); offT(); offV(); client.send({ action: 'serverstats', interval: 0 }) }
  }, [client])

  const info = sinfo ?? props.serverinfo
  return (
    <div class="grid gap-[var(--gap)] max-w-3xl items-start">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-[var(--gap)]">
        <Stat label="Server" value={info?.name ?? '—'} />
        <Stat label="Version" value={ver ?? (info?.info?.ver ?? info?.ver ?? '—')} />
        <Stat label="Free memory" value={stats ? (stats.freemem / 1e9).toFixed(1) + ' GB' : '—'} />
        <Stat label="Total memory" value={stats ? (stats.totalmem / 1e9).toFixed(1) + ' GB' : '—'} />
      </div>
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-1 text-[13px]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-1 flex items-center gap-1.5"><ServerIcon size={13} /> Endpoints</div>
        <KV k="Web port" v={info?.port ?? '—'} />
        <KV k="CIRA (MPS) port" v={info?.mpsport ?? '—'} />
        <KV k="Connected agents" v={stats?.values?.ServerState?.AgentSessions ?? '—'} />
        <KV k="Connected users" v={stats?.values?.ServerState?.ConnectedUsers ?? '—'} />
        <KV k="Intel AMT links" v={stats?.values?.ServerState?.ConnectedIntelAMT ?? '—'} />
      </div>
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-1 text-[13px]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-1">Login rate limiting (live, server-driven)</div>
        <KV k="Enabled" v={policy ? String(policy.enabled) : '—'} />
        <KV k="Max attempts" v={policy?.count ?? '—'} />
        <KV k="Window" v={policy ? policy.windowMinutes + ' min' : '—'} />
        <KV k="Blocking" v={policy?.blocking ?? '—'} />
      </div>
    </div>
  )
}

function Stat(p: { label: string; value: any }) {
  return (
    <div class="rounded-card border border-line bg-surface px-4 py-3">
      <div class="text-[11px] uppercase tracking-wide text-ink-dim">{p.label}</div>
      <div class="text-[15px] font-semibold mt-0.5 truncate">{String(p.value)}</div>
    </div>
  )
}
function KV(props: { k: string; v: any }) {
  return (
    <div class="flex justify-between gap-3 py-0.5 border-b border-line/40 last:border-0">
      <span class="text-ink-dim">{props.k}</span><span class="font-mono text-[12px]">{String(props.v)}</span>
    </div>
  )
}
