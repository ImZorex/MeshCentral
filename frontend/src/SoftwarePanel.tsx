// Software inventory overlay — control.ashx {action:'software', nodeid, type:'installedapps'}.
// Reply: {action:'software', nodeid, value:<JSON-encoded string of [{name,version,publisher,uninstall,location,date}]>};
// permission routing acks with {action:'software', responseid, result:'OK'|'Denied'} (meshuser.js:1014).
// Uninstall = type:'uninstallapp', value = base64 of the app's uninstall command; needs device admin rights.

import { useEffect, useRef, useState } from 'preact/hooks'
import { Package, X } from 'lucide-preact'
import type { McClient } from './mcclient'

interface App { name: string; version?: string; publisher?: string; date?: string; uninstall?: string; location?: string }

const toB64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function SoftwarePanel(props: { client: McClient; dev: { id: string; name: string }; toast: (s: string) => void; onClose: () => void }) {
  const { client, dev, toast, onClose } = props
  const [apps, setApps] = useState<App[] | null>(null)
  const [q, setQ] = useState('')
  const pending = useRef<'load' | 'uninstall' | null>(null)

  useEffect(() => {
    const off = client.on('software', (m: any) => {
      if (m.responseid) { // routing ack: OK = delivered, Denied = rights check failed
        if (m.responseid === 'spa-sw-req' || m.responseid === 'spa-sw-uninst') {
          if (m.result === 'Denied') { toast(m.responseid === 'spa-sw-uninst' ? 'Uninstall denied — needs device administrator rights' : 'Software inventory denied'); if (m.responseid === 'spa-sw-req') setApps([]) }
          else if (m.responseid === 'spa-sw-uninst' && pending.current === 'uninstall') { toast('Uninstall command delivered'); pending.current = null }
        }
        return
      }
      if (m.nodeid && m.nodeid !== dev.id) return
      if (typeof m.value === 'string') {
        let parsed: any
        try { parsed = JSON.parse(m.value) } catch { parsed = m.value }
        if (Array.isArray(parsed)) { setApps(parsed.map((a: any) => ({ name: String(a.name ?? ''), version: a.version, publisher: a.publisher, date: a.date ?? a.installDate, uninstall: a.uninstall ?? a.cmd, location: a.location }))); pending.current = null; return }
        if (parsed && typeof parsed === 'object') {
          if (parsed.error) { toast('Software: ' + parsed.error); setApps([]); pending.current = null; return }
          if (parsed.success === true) { toast('Uninstall: ' + (parsed.result ?? 'delivered')); pending.current = null; return }
        }
      }
    })
    pending.current = 'load'
    client.send({ action: 'software', nodeid: dev.id, type: 'installedapps', responseid: 'spa-sw-req' })
    const t = setTimeout(() => { if (pending.current === 'load') { toast('No software reply from agent (device may be offline)'); setApps(a => a ?? []) } }, 15000)
    return () => { off(); clearTimeout(t) }
  }, [dev.id])

  function uninstall(a: App) {
    const cmd = a.uninstall || a.name
    if (!cmd) { toast('This entry has no uninstall command'); return }
    pending.current = 'uninstall'
    client.send({ action: 'software', nodeid: dev.id, type: 'uninstallapp', value: toB64(cmd), responseid: 'spa-sw-uninst' })
  }

  const shown = (apps ?? []).filter(a => !q || (a.name + ' ' + (a.publisher ?? '')).toLowerCase().includes(q.toLowerCase()))
    .sort((x, y) => x.name.localeCompare(y.name))

  return (
    <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
      <div class="h-10 px-3 flex items-center gap-2 border-b border-line bg-raised text-[13px] shrink-0">
        <Package size={14} class="text-accent-hi" /><span class="font-medium">{dev.name}</span>
        <span class="text-ink-dim text-[12px]">installed software</span>
        <input value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="Filter…  (name, publisher)"
          class="ml-4 h-7 w-64 px-2 rounded-md bg-raised border border-line text-[12px] focus:outline-none focus:border-accent" />
        {apps && <span class="text-ink-dim text-[12px]">{shown.length} / {apps.length}</span>}
        <button class="ml-auto p-1 rounded hover:bg-hover" onClick={onClose}><X size={15} /></button>
      </div>
      <div class="flex-1 overflow-auto">
        {!apps && <div class="p-4 text-ink-dim text-[13px]">Querying agent (this can take ~30 s)…</div>}
        {apps && shown.length === 0 && <div class="p-4 text-ink-dim text-[13px]">No matching software{apps.length ? ' (' + apps.length + ' total)' : ''}.</div>}
        {shown.length > 0 && (
          <table class="w-full text-[13px]">
            <thead>
              <tr class="text-ink-dim text-left border-b border-line sticky top-0 bg-surface">
                <th class="px-3 py-1.5 font-medium">Name</th><th class="px-3 py-1.5 font-medium w-32">Version</th>
                <th class="px-3 py-1.5 font-medium">Publisher</th><th class="px-3 py-1.5 font-medium w-28">Installed</th>
                <th class="px-3 py-1.5 font-medium text-right w-24">Uninstall</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a, i) => (
                <tr key={i} class="border-b border-line/50 last:border-0 hover:bg-hover">
                  <td class="px-3 py-1.5 font-medium truncate max-w-[24rem]" title={a.location || a.name}>{a.name}</td>
                  <td class="px-3 py-1.5 text-ink-dim font-mono text-[12px]">{a.version ?? ''}</td>
                  <td class="px-3 py-1.5 text-ink-dim truncate">{a.publisher ?? ''}</td>
                  <td class="px-3 py-1.5 text-ink-dim text-[12px]">{a.date ?? ''}</td>
                  <td class="px-3 py-1.5 text-right">
                    <button class="text-bad hover:opacity-80 text-[12px]" title={a.uninstall ? 'Run uninstall command (needs device admin rights)' : 'No uninstall command'}
                      onClick={() => uninstall(a)}>Uninstall</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
