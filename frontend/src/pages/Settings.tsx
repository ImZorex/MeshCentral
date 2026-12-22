import { useEffect, useState } from 'preact/hooks'
import { Server } from 'lucide-preact'
import type { Portal } from './Devices'

// Settings v1 = what is genuinely wired. Config editing lands with Phase 3f.
export function SettingsPage(props: { portal: Portal }) {
  const { client } = props.portal
  const [policy, setPolicy] = useState<any>(null)
  const [sinfo, setSinfo] = useState<any>(null)

  useEffect(() => {
    fetch('/loginpolicy', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setPolicy).catch(() => {})
    if (!client) return
    const off = client.on('serverinfo', (m) => setSinfo(m.serverinfo ?? null))
    // serverinfo has no request form on the user socket; rely on the welcome push.
    return () => off()
  }, [client])

  return (
    <div class="grid md:grid-cols-2 gap-[var(--gap)] items-start max-w-3xl">
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-1 text-[13px]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-1 flex items-center gap-1.5"><Server size={13} /> Server</div>
        <KV k="Name" v={sinfo?.name ?? '—'} />
        <KV k="Web port" v={sinfo?.port ?? '—'} />
        <KV k="CIRA (MPS) port" v={sinfo?.mpsport ?? '—'} />
      </div>
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-1 text-[13px]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-1">Login rate limiting (live, server-driven)</div>
        <KV k="Enabled" v={policy ? String(policy.enabled) : '—'} />
        <KV k="Max attempts" v={policy?.count ?? '—'} />
        <KV k="Window" v={policy ? policy.windowMinutes + ' min' : '—'} />
        <KV k="Blocking" v={policy?.blocking ?? '—'} />
      </div>
      <div class="md:col-span-2 rounded-card border border-line bg-surface p-[var(--pad-card)] text-[13px] text-ink-dim">
        More server settings (agent policies, certificate, SMTP, plugins) are ported in
        <b class="text-ink"> Phase 3d–3f</b> — the legacy dialogs remain available until then.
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
