import { useEffect, useState } from 'preact/hooks'
import { t, tl } from '../i18n'
import {Sparkles, ChevronRight, X,  Activity, Boxes, Server, Shield, AlertTriangle, CheckCircle2 } from 'lucide-preact'
import type { Portal } from './Devices'
import type { McGroup } from './Groups'
import type { McUser } from './Users'

export function DashboardPage(props: { portal: Portal; groups: McGroup[]; users: McUser[] }) {
  const { client, devices } = props.portal
  const [events, setEvents] = useState<any[] | null>(null)

  useEffect(() => {
    if (!client) return
    const off = client.on('events', (m: any) => { if (m.tag === 'spa' && !m.nodeid) { setEvents((m.events ?? []).slice(0, 14)); off() } })
    client.send({ action: 'events', tag: 'spa' })
    setTimeout(() => off(), 8000)
    return () => off()
  }, [client])

  const online = devices.filter(d => d.online).length
  const admins = props.users.filter(u => u.siteadmin === 0xFFFFFFFF).length
  const byGroup = props.groups.map(g => ({ g, devs: devices.filter(d => (d as any).groupId === g.id) }))

  const [obDismissed, setObDismissed] = useState(() => localStorage.getItem('mc.onboard.dismissed') === '1')
  const steps = [
    { label: tl('onboard.step.groups', 'Create your first device group'), href: '#/groups' },
    { label: tl('onboard.step.invite', 'Generate an agent invite link'), href: '#/groups' },
    { label: tl('onboard.step.connect', 'Connect your first device'), href: '#/onboarding' },
  ]
  return (
    <div class="grid gap-[var(--gap)]">
      {!obDismissed && (
        <div class="rounded-card border border-line bg-raised p-4 relative">
          <button class="absolute right-2 top-2 p-1 rounded hover:bg-hover text-ink-dim" title={tl('common.dismiss', 'Dismiss')}
            onClick={() => { localStorage.setItem('mc.onboard.dismissed', '1'); setObDismissed(true) }}><X size={14} /></button>
          <div class="flex items-center gap-2 mb-1"><Sparkles size={16} class="text-accent-hi" /><span class="font-medium text-[14px]">{tl('onboard.title', 'Welcome to MeshCentral Next')}</span></div>
          <div class="text-[12.5px] text-ink-dim mb-3">{tl('onboard.subtitle', 'Three steps to get your fleet online.')}</div>
          <div class="flex flex-wrap gap-2">
            {steps.map(s => <a key={s.label} href={s.href} class="px-3 py-1.5 rounded-md border border-line hover:bg-hover text-[12.5px] inline-flex items-center gap-1.5"><ChevronRight size={12} class="text-accent-hi" />{s.label}</a>)}
          </div>
        </div>
      )}
      <div class="grid grid-cols-2 md:grid-cols-4 gap-[var(--gap)]">
        <Stat icon={Activity} label="Online" value={online} tone="text-ok" numTone="text-accent-hi" to="#/devices" />
        <Stat icon={Boxes} label="Devices" value={devices.length} tone="text-accent" numTone="text-accent" to="#/devices" />
        <Stat icon={Shield} label="Groups" value={props.groups.length} tone="text-accent-hi" numTone="text-accent-hi/80" to="#/groups" />
        <Stat icon={Server} label="Admins" value={admins} tone="text-accent/75" numTone="text-accent/60" to="#/users" />
      </div>

      <div class="grid md:grid-cols-2 gap-[var(--gap)] items-start">
        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
          <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-2">Per group</div>
          {byGroup.map(({ g, devs }) => (
            <div key={g.id} class="flex justify-between text-[13px] py-1 border-b border-line/40 last:border-0">
              <span>{g.name}</span>
              <span class="text-ink-dim tabular-nums">{devs.filter(d => d.online).length}/{devs.length} online</span>
            </div>
          ))}
          {byGroup.length === 0 && <div class="text-[13px] text-ink-dim">No groups.</div>}
        </div>

        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
          <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-2">Recent server events</div>
          {events == null && <div class="text-[13px] text-ink-dim">Loading…</div>}
          {(events ?? []).map((e, i) => (
            <div key={i} class="flex gap-2 items-start py-1 text-[12px] border-b border-line/40 last:border-0">
              {e.action === 'disconnected' || e.action === 'failedaccess' || e.action === 'authfailed'
                ? <AlertTriangle size={13} class="text-bad shrink-0 mt-0.5" />
                : <CheckCircle2 size={13} class="text-ink-dim shrink-0 mt-0.5" />}
              <span class="text-ink-dim flex-1">{(e.msg ?? e.action ?? '').slice(0, 110)}</span>
              <span class="text-ink-dim/70 shrink-0">{e.time ? new Date(e.time).toLocaleTimeString() : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Stat(props: { icon: any; label: string; value: number; tone: string; numTone: string; to: string }) {
  const I = props.icon
  return (
    <a href={props.to} class="rounded-card border border-line bg-surface px-6 py-7 flex items-center gap-5 hover:border-accent transition-colors no-underline">
      <I size={36} class={props.tone} />
      <div>
        <div class="text-[13px] uppercase tracking-wide text-ink-dim">{props.label}</div>
        <div class={"text-[34px] font-bold leading-tight " + props.numTone}>{props.value}</div>
      </div>
    </a>
  )
}
