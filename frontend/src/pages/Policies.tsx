import { useState } from 'preact/hooks'
import { ShieldCheck, Eye, Terminal, FolderTree, Power, Save, Radio } from 'lucide-preact'
import type { Portal } from './Devices'

// Group policy per MeshCentral's native mesh fields (meshuser.js case 'editmesh'):
// consent bitmask (CONSENT_*), flags (bit 4 = record interactive sessions), expireDevs.
const CONSENT = {
  desktopNotify: 1, terminalNotify: 2, filesNotify: 4,
  desktopPrompt: 8, terminalPrompt: 16, filesPrompt: 32,
  toolbar: 64,
} as const

interface Draft { meshid: string; name: string; consent: number; flags: number; expireDevs: number }

function toDraft(g: any): Draft {
  return { meshid: g.id, name: g.name, consent: g.consent ?? 0, flags: g.flags ?? 0, expireDevs: g.expireDevs ?? 0 }
}

const Toggles: Array<{ bit: number; label: string; hint: string; icon: any }> = [
  { bit: CONSENT.desktopNotify, label: 'Notify on remote desktop', hint: 'user sees a toast when someone views', icon: Eye },
  { bit: CONSENT.desktopPrompt, label: 'Prompt for remote desktop', hint: 'device-side consent dialog required', icon: Eye },
  { bit: CONSENT.terminalNotify, label: 'Notify on terminal', hint: '', icon: Terminal },
  { bit: CONSENT.terminalPrompt, label: 'Prompt for terminal', hint: '', icon: Terminal },
  { bit: CONSENT.filesNotify, label: 'Notify on file access', hint: '', icon: FolderTree },
  { bit: CONSENT.filesPrompt, label: 'Prompt for file access', hint: '', icon: FolderTree },
  { bit: CONSENT.toolbar, label: 'Show connection toolbar', hint: 'banner on the remote desktop', icon: Power },
]

export function PoliciesPage(props: { portal: Portal; groups: any[]; refresh: () => void }) {
  const { client } = props.portal
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const draftOf = (g: any): Draft => drafts[g.id] ?? toDraft(g)
  const dirty = (g: any) => { const d = draftOf(g); const o = toDraft(g); return d.consent !== o.consent || d.flags !== o.flags || d.expireDevs !== o.expireDevs }

  function save(d: Draft) {
    if (!client) return
    // editmesh has no success ack; the meshchange event broadcast IS the confirmation
    // (App.tsx already refreshes on it). Errors answer with {action:'editmesh', responseid}.
    const off = client.on('editmesh', (m: any) => {
      if (m.responseid === 'spa-policy') { props.portal.toast('Policy change failed: ' + (m.err ?? m.result ?? 'error')); off() }
    })
    setTimeout(() => off(), 8000)
    client.send({ action: 'editmesh', meshid: d.meshid, consent: d.consent, flags: d.flags, expireDevs: d.expireDevs, responseid: 'spa-policy' })
    props.portal.toast('Policy saved')
    setDrafts((cur) => { const n = { ...cur }; delete n[d.meshid]; return n })
  }

  return (
    <div class="grid gap-[var(--gap)]">
      {props.groups.map((g: any) => {
        const d = draftOf(g)
        return (
          <div key={g.id} class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid gap-3 max-w-3xl">
            <div class="flex items-center gap-2">
              <ShieldCheck size={15} class="text-accent-hi" />
              <span class="font-semibold text-[14px]">{g.name}</span>
              <span class="text-ink-dim text-[12px]">{g.devices ?? 0} devices · {g.users ?? 0} users</span>
              <button disabled={!dirty(g)} onClick={() => save(d)}
                class="ml-auto h-8 px-3 rounded-md text-[13px] font-medium flex items-center gap-1.5 disabled:opacity-40 bg-accent hover:bg-accent-hi text-white">
                <Save size={13} /> Save policy
              </button>
            </div>
            <div class="grid md:grid-cols-2 gap-x-6 gap-y-2">
              {Toggles.map(t => (
                <label class="flex items-center gap-2 text-[13px] cursor-pointer">
                  <input type="checkbox" checked={(d.consent & t.bit) !== 0}
                    onChange={(e) => {
                      const on = (e.target as HTMLInputElement).checked
                      setDrafts(c => ({ ...c, [g.id]: { ...d, consent: on ? d.consent | t.bit : d.consent & ~t.bit } }))
                    }} />
                  <t.icon size={13} class="text-ink-dim" /> {t.label}
                  {t.hint && <span class="text-ink-dim text-[11px]">— {t.hint}</span>}
                </label>
              ))}
              <label class="flex items-center gap-2 text-[13px] cursor-pointer">
                <input type="checkbox" checked={(d.flags & 4) !== 0}
                  onChange={(e) => {
                    const on = (e.target as HTMLInputElement).checked
                    setDrafts(c => ({ ...c, [g.id]: { ...d, flags: on ? d.flags | 4 : d.flags & ~4 } }))
                  }} />
                <Radio size={13} class="text-ink-dim" /> Record interactive sessions
              </label>
              <label class="flex items-center gap-2 text-[13px]">
                Expire offline devices after
                <input type="number" min={0} max={2000} value={d.expireDevs}
                  class="h-7 w-20 px-2 rounded-md bg-raised border border-line text-[13px] text-ink"
                  onInput={(e) => setDrafts(c => ({ ...c, [g.id]: { ...d, expireDevs: parseInt((e.target as HTMLInputElement).value) || 0 } }))} />
                days
              </label>
            </div>
          </div>
        )
      })}
    </div>
  )
}
