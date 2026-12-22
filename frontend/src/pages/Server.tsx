import { useEffect, useRef, useState } from 'preact/hooks'
import { Save, RotateCcw, Plug, Plus, Trash2, Power } from 'lucide-preact'
import type { Portal } from './Devices'

interface PluginDoc { _id: string; name?: string; description?: string; enabled?: boolean; version?: number }

export function ServerPage(props: { portal: Portal; serverinfo: any }) {
  const { client } = props.portal
  const [cfgText, setCfgText] = useState('')
  const [orig, setOrig] = useState('')
  const [stats, setStats] = useState<any>(null)
  const [plugins, setPlugins] = useState<PluginDoc[]>([])
  const [plugUrl, setPlugUrl] = useState('')
  const loaded = useRef(false)

  useEffect(() => {
    if (!client) return
    const offCfg = client.on('serverconfig', (m: any) => {
      if (m.responseid === 'spa-save') { props.portal.toast(m.result === 'ok' ? 'Saved to config.json — restart server to apply' : 'Save failed: ' + (m.result ?? '')); offCfg() }
      else if (typeof m.data === 'string') { if (!loaded.current) { loaded.current = true; setCfgText(m.data); setOrig(m.data) } }
    })
    const offStats = client.on('serverstats', (m: any) => setStats(m))
    const offPlug = client.on('updatePluginList', (m: any) => setPlugins(m.list ?? []))
    const offErr = client.on('pluginError', (m: any) => props.portal.toast('Plugin error: ' + (m.msg ?? '')))
    client.send({ action: 'serverconfig' })
    client.send({ action: 'plugins' })
    client.send({ action: 'serverstats', interval: 3000 })
    return () => { offCfg(); offStats(); offPlug(); offErr(); client.send({ action: 'serverstats' }) }
  }, [client])

  function save() {
    if (!client) return
    const txt = cfgText
    try { JSON.parse(txt) } catch (e: any) { props.portal.toast('Invalid JSON: ' + e.message); return }
    const off = client.on('serverconfig', (m: any) => {
      if (m.responseid === 'spa-save') { if (m.result === 'ok') { setOrig(txt); props.portal.toast('Saved to config.json — restart server to apply') } else props.portal.toast('Save failed: ' + (m.result ?? '')); off() }
    })
    client.send({ action: 'serverconfig', set: txt, responseid: 'spa-save' })
    setTimeout(() => off(), 8000)
  }

  const dirty = cfgText !== orig

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-[var(--gap)]">
        <Stat label="Server" value={props.serverinfo?.name ?? '—'} />
        <Stat label="Version" value={props.serverinfo?.info?.ver ?? props.serverinfo?.ver ?? '—'} />
        <Stat label="Free memory" value={stats ? (stats.freemem / 1e9).toFixed(1) + ' GB' : '—'} />
        <Stat label="Total memory" value={stats ? (stats.totalmem / 1e9).toFixed(1) + ' GB' : '—'} />
      </div>

      <div class="rounded-card border border-line bg-surface">
        <div class="flex items-center justify-between px-4 py-2.5 border-b border-line">
          <div class="font-medium text-[13px]">Configuration (config.json)</div>
          <div class="flex items-center gap-2">
            {dirty && <span class="text-[11px] text-warn">unsaved changes</span>}
            <button onClick={() => setCfgText(orig)} disabled={!dirty} title="Discard changes"
              class="h-7 px-2 rounded-md border border-line text-[12px] flex items-center gap-1 disabled:opacity-40 hover:bg-hover"><RotateCcw size={12} /> Revert</button>
            <button onClick={save} disabled={!dirty}
              class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium flex items-center gap-1"><Save size={12} /> Save</button>
          </div>
        </div>
        <textarea value={cfgText} spellcheck={false}
          onInput={(e) => setCfgText((e.target as HTMLTextAreaElement).value)}
          class="w-full h-72 p-3 bg-transparent font-mono text-[12px] leading-[1.5] focus:outline-none resize-y" />
      </div>

      <div class="rounded-card border border-line bg-surface">
        <div class="px-4 py-2.5 border-b border-line font-medium text-[13px] flex items-center gap-2"><Plug size={14} class="text-accent-hi" /> Plugins</div>
        {plugins.length > 0 && (
          <div class="divide-y divide-line/50">
            {plugins.map(pl => (
              <div key={pl._id} class="flex items-center gap-3 px-4 py-2 text-[13px]">
                <span class="flex-1 truncate">{pl.name ?? pl._id}</span>
                <span class={"text-[11px] px-1.5 py-0.5 rounded " + (pl.enabled ? 'bg-accent/20 text-accent-hi' : 'text-ink-dim border border-line')}>{pl.enabled ? 'enabled' : 'disabled'}</span>
                <button title="Reload plugin" class="p-1 rounded text-ink-dim hover:text-ink hover:bg-raised"
                  onClick={() => client?.send({ action: 'reloadplugin', id: pl._id })}><Power size={13} /></button>
                <button title={pl.enabled ? 'Disable plugin' : 'Re-enable (install) plugin'} class="p-1 rounded text-ink-dim hover:text-ink hover:bg-raised"
                  onClick={() => client?.send(pl.enabled ? { action: 'disableplugin', id: pl._id } : { action: 'installplugin', id: pl._id })}><Power size={13} /></button>
                <button title="Remove plugin" class="p-1 rounded text-ink-dim hover:text-bad hover:bg-raised"
                  onClick={() => client?.send({ action: 'removeplugin', id: pl._id })}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        )}
        <div class="flex items-center gap-2 px-4 py-3 border-t border-line">
          <input value={plugUrl} onInput={(e) => setPlugUrl((e.target as HTMLInputElement).value)} placeholder="Install plugin from URL (npm package or .zip)"
            class="flex-1 h-[var(--input-h)] px-3 rounded-md bg-raised border border-line text-[13px] focus:outline-none focus:border-accent" />
          <button disabled={!plugUrl.trim()} onClick={() => { client?.send({ action: 'addplugin', url: plugUrl.trim() }); setPlugUrl('') }}
            class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium flex items-center gap-1.5"><Plus size={14} /> Install</button>
        </div>
        <p class="px-4 pb-3 text-[11px] text-ink-dim">Plugin changes require a server restart to fully apply.</p>
      </div>
    </div>
  )
}

function Stat(p: { label: string; value: string }) {
  return (
    <div class="rounded-card border border-line bg-surface px-4 py-3">
      <div class="text-[11px] uppercase tracking-wide text-ink-dim">{p.label}</div>
      <div class="text-[15px] font-semibold mt-0.5 truncate">{p.value}</div>
    </div>
  )
}
