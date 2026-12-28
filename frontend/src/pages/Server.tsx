import { useEffect, useState } from 'preact/hooks'
import { Server as ServerIcon, Cpu, MemoryStick, HardDrive, Activity, Clock } from 'lucide-preact'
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
    client.send({ action: 'serverstats', interval: 3000 })
    return () => { offS(); offT(); offV(); client.send({ action: 'serverstats', interval: 0 }) }
  }, [client])

  const info = sinfo ?? props.serverinfo
  const sv = stats?.values?.ServerState
  const memTotal = stats?.totalmem ?? 0
  const memAvail = stats?.availablemem ?? stats?.freemem ?? 0
  const memUsed = memTotal - memAvail
  const swapUsed = (stats?.swapTotal ?? 0) - (stats?.swapFree ?? 0)
  return (
    <div class="grid gap-[var(--gap)] max-w-4xl items-start">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-[var(--gap)]">
        <Stat label="Server" value={info?.name ?? '—'} />
        <Stat label="Version" value={ver ?? (info?.info?.ver ?? info?.ver ?? '—')} />
        <Stat label="Commit" value={stats?.git ?? '—'} />
        <Stat label="CPU" value={stats?.cpu != null ? stats.cpu + '%' : '—'} />
      </div>

      <Panel icon={<Cpu size={13} />} title="CPU">
        <div class="text-[11px] text-ink-dim mb-1.5">Overall {stats?.cpu != null ? stats.cpu + '%' : 'sampling…'} · load {stats?.cpuavg?.map((x: number) => x.toFixed(2)).join(' ') ?? '—'}</div>
        <div class="grid grid-cols-8 md:grid-cols-16 gap-1 items-end h-12">
          {(stats?.cores ?? []).map((c: number, i: number) => (
            <div key={i} title={'cpu' + i + ': ' + c + '%'} class="h-full flex items-end">
              <div class="w-full rounded-sm bg-accent-hi" style={{ height: Math.max(4, c) + '%' }} />
            </div>
          ))}
        </div>
        {(stats?.cores ?? []).length > 0 && <div class="text-[11px] text-ink-dim mt-1">{stats.cores.length} cores</div>}
      </Panel>

      <Panel icon={<MemoryStick size={13} />} title="Memory">
        <Bar label="RAM" used={memUsed} total={memTotal} />
        {stats?.swapTotal > 0 && <Bar label="Swap" used={swapUsed} total={stats.swapTotal} />}
        <div class="text-[11px] text-ink-dim mt-1">total {gb(memTotal)} · used {gb(memUsed)} · free {gb(memAvail)}{stats?.swapTotal > 0 ? ` · swap ${gb(swapUsed)}/${gb(stats.swapTotal)}` : ''}</div>
      </Panel>

      <Panel icon={<HardDrive size={13} />} title="Disk usage (per mount)">
        {(stats?.disks ?? []).length === 0 ? <div class="text-[13px] text-ink-dim">—{stats && stats.disks == null ? ' (not reported on this platform)' : ''}</div> :
          stats.disks.map((d: any) => <Bar key={d.mnt} label={d.mnt} sub={d.type} used={d.used} total={d.total} />)}
      </Panel>

      <Panel icon={<Activity size={13} />} title="Network">
        <div class="grid grid-cols-2 gap-3 text-[13px]">
          <div><span class="text-ink-dim">In&nbsp;</span><span class="font-mono">{rate(stats?.netIn)}</span></div>
          <div><span class="text-ink-dim">Out&nbsp;</span><span class="font-mono">{rate(stats?.netOut)}</span></div>
        </div>
      </Panel>

      <Panel icon={<Clock size={13} />} title="Uptime & sessions">
        <KV k="Machine uptime" v={dur(stats?.uptime)} />
        <KV k="Server process uptime" v={dur(stats?.serverUptime)} />
        <KV k="Connected agents" v={sv?.AgentSessions ?? '—'} />
        <KV k="User sessions" v={sv?.UsersSessions ?? '—'} />
        <KV k="Active relay sessions" v={sv?.RelaySessions ?? '—'} />
        <KV k="Connected Intel AMT" v={sv?.ConnectedIntelAMT ?? '—'} />
      </Panel>

      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-1 text-[13px]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-1 flex items-center gap-1.5"><ServerIcon size={13} /> Endpoints</div>
        <KV k="Web port" v={info?.port ?? '—'} />
        <KV k="CIRA (MPS) port" v={info?.mpsport ?? '—'} />
        <KV k="Connected users" v={sv?.ConnectedUsers ?? '—'} />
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
function Panel(p: { icon: any; title: string; children: any }) {
  return (
    <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] text-[13px]">
      <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-2 flex items-center gap-1.5">{p.icon} {p.title}</div>
      {p.children}
    </div>
  )
}
function Bar(p: { label: string; sub?: string; used: number; total: number }) {
  const pct = p.total > 0 ? Math.min(100, Math.round(p.used / p.total * 100)) : 0
  return (
    <div class="mb-2 last:mb-0">
      <div class="flex justify-between text-[13px] mb-0.5">
        <span class="font-mono">{p.label}{p.sub ? <span class="text-ink-dim font-sans"> · {p.sub}</span> : null}</span>
        <span class="text-ink-dim">{fmt(p.used)} / {fmt(p.total)} ({pct}%)</span>
      </div>
      <div class="h-1.5 rounded-full bg-hover overflow-hidden">
        <div class={`h-full rounded-full ${pct > 85 ? 'bg-bad' : pct > 70 ? 'bg-warn' : 'bg-accent'}`} style={{ width: pct + '%' }} />
      </div>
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
function fmt(n: number) {
  if (!isFinite(n)) return '—'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ }
  return n.toFixed(n >= 100 || i === 0 ? 0 : 1) + ' ' + u[i]
}
const gb = (n: number) => (n / 1e9).toFixed(1) + ' GB'
const rate = (n?: number) => n == null ? 'sampling…' : fmt(n) + '/s'
const dur = (s?: number) => s == null ? '—' : s >= 86400 ? Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h' : s >= 3600 ? Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm' : Math.floor(s / 60) + 'm ' + s % 60 + 's'
