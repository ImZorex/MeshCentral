import { useEffect, useRef, useState } from 'preact/hooks'
import { Save, RotateCcw, Plug, Plus, Trash2, Power, Search, Mail, Shield, SlidersHorizontal, Globe } from 'lucide-preact'
import type { Portal } from './Devices'

interface PluginDoc { _id: string; name?: string; description?: string; enabled?: boolean; version?: number }
interface ScanHit { ip?: string; state?: number; ver?: string }

// Server configuration lives here; read-only server state lives on the Server page.
export function SettingsPage(props: { portal: Portal }) {
  const { client } = props.portal
  const [cfgText, setCfgText] = useState('')
  const [orig, setOrig] = useState('')
  const [plugins, setPlugins] = useState<PluginDoc[]>([])
  const [plugUrl, setPlugUrl] = useState('')
  const [domains, setDomains] = useState<{ key: string; dns: string; newaccounts: boolean; agentinvitecodes: boolean }[]>([])
  const [certs, setCerts] = useState<any[]>([])
  const [leActive, setLeActive] = useState(false)
  const [newDom, setNewDom] = useState('')
  const loaded = useRef(false)
  const origKeysRef = useRef<string[]>([])

  // Structured form state, hydrated from the live config.json
  const [sName, setSName] = useState('')
  const [sNewAcc, setSNewAcc] = useState(true)
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState('587')
  const [smtpFrom, setSmtpFrom] = useState('')
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpPass, setSmtpPass] = useState('')
  const [leEmail, setLeEmail] = useState('')
  const [leOn, setLeOn] = useState(false)
  const [scanRange, setScanRange] = useState('')
  const [scanResults, setScanResults] = useState<ScanHit[] | null>(null)
  const [scanning, setScanning] = useState(false)

  useEffect(() => {
    if (!client) return
    const offCfg = client.on('serverconfig', (m: any) => {
      if (m.responseid === 'spa-save' || m.responseid === 'spa-form') {
        if (m.result === 'ok') { if (m.responseid === 'spa-save') setOrig(cfgText); props.portal.toast('Saved to config.json — restart server to apply') }
        else props.portal.toast('Save failed: ' + (m.result ?? ''))
        offCfg()
      } else if (typeof m.data === 'string') {
        if (!loaded.current) {
          loaded.current = true; setCfgText(m.data); setOrig(m.data)
          try { hydrate(JSON.parse(m.data)) } catch (x) { }
        }
      }
    })
    const offPlug = client.on('updatePluginList', (m: any) => setPlugins(m.list ?? []))
    const offErr = client.on('pluginError', (m: any) => props.portal.toast('Plugin error: ' + (m.msg ?? '')))
    // scanamtdevice results arrive WRAPPED in {action:'event', event:{action:'scanamtdevice', results}}
    const offScan = client.on('event', (m: any) => {
      const e: any = m.event || {}
      if (e.action === 'scanamtdevice' && e.results != null) { setScanResults(Object.values(e.results)); setScanning(false) }
    })
    const offCert = client.on('certinfo', (m: any) => { if (m.certificates) { setCerts(m.certificates); setLeActive(!!m.leActive) } })
    client.send({ action: 'serverconfig' })
    client.send({ action: 'plugins' })
    client.send({ action: 'certinfo' })
    return () => { offCfg(); offPlug(); offErr(); offScan(); offCert() }
  }, [client])

  function hydrate(j: any) {
    const st = j.settings ?? {}
    setSName(st.name ?? ''); setSNewAcc(st.newaccounts !== false)
    const mail = j.smtp ?? {}
    setSmtpHost(mail.host ?? ''); setSmtpPort(String(mail.port ?? 587)); setSmtpFrom(mail.from ?? '')
    setSmtpUser(mail.auth?.user ?? ''); setSmtpPass('')
    const le = j.letsencrypt ?? {}
    setLeOn(Object.keys(le).length > 0 && le._enabled !== false); setLeEmail(le.email ?? '')
    const dom = (j.domains ?? {})
    const def = dom[''] ?? dom.Default ?? {}
    setScanRange(def.amtmanager?.deviceRelayScanRanges ?? '')
    (origKeysRef.current = Object.keys(dom)), setDomains(Object.keys(dom).map(k => ({ key: k, dns: dom[k]?.dns ?? '', newaccounts: dom[k]?.newaccounts !== false, agentinvitecodes: dom[k]?.agentinvitecodes === true })))
  }

  function domainPatch() {
    const out: any = {}
    for (const d of domains) out[d.key] = {
      dns: d.dns.trim() || null,
      newaccounts: d.key === '' ? undefined : (d.newaccounts ? null : false),
      agentinvitecodes: d.agentinvitecodes ? true : null,
      ...(d.key === '' ? { amtmanager: { deviceRelayScanRanges: scanRange || null } } : {})
    }
    for (const k of origKeysRef.current) if (!domains.some(d => d.key === k)) out[k] = null
    return out
  }

  function saveForm() {
    if (!client) return
    // Only the keys this form owns; null deletes, omitted (undefined) keeps existing — server deep-merges.
    const patch: any = {
      settings: { name: sName || null, newaccounts: sNewAcc ? null : false },
      smtp: smtpHost ? {
        host: smtpHost, port: +smtpPort || 587, from: smtpFrom || null,
        auth: smtpUser ? { user: smtpUser, ...(smtpPass ? { pass: smtpPass } : {}) } : null
      } : null,
      letsencrypt: leOn ? { email: leEmail || null } : null,
      domains: domainPatch(),
    }
    client.send({ action: 'serverconfig', set: JSON.stringify(patch), merge: true, responseid: 'spa-form' })
  }

  function runScan() {
    if (!client || !scanRange.trim()) return
    setScanResults(null); setScanning(true)
    client.send({ action: 'scanamtdevice', range: scanRange.trim() })
    setTimeout(() => setScanning(false), 45000)
  }

  const dirty = cfgText !== orig

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <Card title="General" icon={<SlidersHorizontal size={14} class="text-accent-hi" />}>
        <div class="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label="Server display name (emails; header shows cert name)"><input class={inp} value={sName} onInput={(e) => setSName((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Allow new account creation">
            <div class="pt-1"><Toggle on={sNewAcc} set={setSNewAcc} /></div>
          </Field>
        </div>
      </Card>

      <Card title="Email (SMTP)" icon={<Mail size={14} class="text-accent-hi" />}>
        <div class="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label="SMTP host (blank = mail disabled)"><input class={inp} value={smtpHost} onInput={(e) => setSmtpHost((e.target as HTMLInputElement).value)} placeholder="smtp.example.com" /></Field>
          <Field label="Port"><input class={inp} value={smtpPort} onInput={(e) => setSmtpPort((e.target as HTMLInputElement).value)} /></Field>
          <Field label="From address"><input class={inp} value={smtpFrom} onInput={(e) => setSmtpFrom((e.target as HTMLInputElement).value)} placeholder="mesh@example.com" /></Field>
          <Field label="User (optional)"><input class={inp} value={smtpUser} onInput={(e) => setSmtpUser((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Password (leave blank to keep current)">
            <input class={inp} type="password" value={smtpPass} onInput={(e) => setSmtpPass((e.target as HTMLInputElement).value)} placeholder={smtpUser ? '••••••••' : ''} autocomplete="new-password" />
          </Field>
        </div>
      </Card>

      <Card title="HTTPS certificates" icon={<Shield size={14} class="text-accent-hi" />}>
        <Field label="Let's Encrypt automatic certificates (requires a public DNS name)">
          <div class="flex items-center gap-3">
            <Toggle on={leOn} set={setLeOn} />
            <input class={inp + ' w-72'} disabled={!leOn} value={leEmail} onInput={(e) => setLeEmail((e.target as HTMLInputElement).value)} placeholder="admin@example.com" />
          </div>
        </Field>
        {certs.length > 0 && (
          <table class="text-[12px] w-full mt-2">
            <thead><tr class="text-left text-ink-dim border-b border-line"><th class="px-2 font-medium">Store / domain</th><th class="px-2 font-medium">Common name</th><th class="px-2 font-medium">Issuer</th><th class="px-2 font-medium">Expires</th><th class="px-2 font-medium">Type</th></tr></thead>
            <tbody>{certs.map((c, i) => (
              <tr key={i} class="border-b border-line/40">
                <td class="px-2 py-1.5 font-mono">{c.name}</td>
                <td class="px-2 py-1.5">{c.cn ?? (c.error ? 'unparsable' : '—')}</td>
                <td class="px-2 py-1.5 truncate max-w-40">{c.issuer ?? '—'}</td>
                <td class="px-2 py-1.5">{c.notAfter ? new Date(c.notAfter).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                <td class="px-2 py-1.5"><span class={c.selfsigned ? 'text-warn' : 'text-good'}>{c.selfsigned ? 'self-signed' : 'CA-signed'}</span></td>
              </tr>))}</tbody></table>
        )}
      </Card>

      <Card title="Domains" icon={<Globe size={14} class="text-accent-hi" />}>
        <div class="grid gap-2">
          <div class="text-[12px] text-ink-dim">Subdomain entries from config.json Domains. Changes need a server restart to take effect. The default domain cannot be removed.</div>
          {domains.map(d => (
            <div key={d.key} class="flex items-center gap-3 text-[13px]">
              <span class="w-44 font-mono text-[12px] truncate">{d.key === '' ? '(default)' : d.key}</span>
              <input class={inp + ' w-56'} placeholder="dns alias (optional)" value={d.dns} onInput={(e) => setDomains(domains.map(x => x.key === d.key ? { ...x, dns: (e.target as HTMLInputElement).value } : x))} />
              <label class="flex items-center gap-2 text-[12px] text-ink-dim"><Toggle on={d.newaccounts} set={(v) => setDomains(domains.map(x => x.key === d.key ? { ...x, newaccounts: v } : x))} /> new accounts</label>
              <label class="flex items-center gap-2 text-[12px] text-ink-dim"><Toggle on={d.agentinvitecodes} set={(v) => setDomains(domains.map(x => x.key === d.key ? { ...x, agentinvitecodes: v } : x))} /> agent invite codes</label>
              {d.key !== '' && <button title="Remove domain" class="p-1 rounded text-ink-dim hover:text-bad" onClick={() => { if (window.confirm('Remove domain "' + d.key + '" from the configuration?')) setDomains(domains.filter(x => x.key !== d.key)) }}><Trash2 size={14} /></button>}
            </div>
          ))}
          <div class="flex items-center gap-2 pt-1 border-t border-line/40">
            <input class={inp + ' w-56'} placeholder="new subdomain name" value={newDom} onInput={(e) => setNewDom((e.target as HTMLInputElement).value)} />
            <button disabled={!/^[A-Za-z][A-Za-z0-9_-]{0,46}$/.test(newDom.trim()) || domains.some(x => x.key === newDom.trim())} class={btnGhost}
              onClick={() => { setDomains([...domains, { key: newDom.trim(), dns: '', newaccounts: false, agentinvitecodes: false }]); setNewDom('') }}><Plus size={13} /> Add domain</button>
          </div>
        </div>
      </Card>

      <Card title="Intel AMT scan" icon={<Search size={14} class="text-accent-hi" />}>
        <div class="flex items-center gap-2">
          <input class={inp + ' flex-1'} value={scanRange} onInput={(e) => setScanRange((e.target as HTMLInputElement).value)} placeholder="192.168.3.1-192.168.3.254" />
          <button disabled={!scanRange.trim() || scanning} onClick={runScan} class={btn}><Search size={13} /> {scanning ? 'Scanning…' : 'Scan'}</button>
        </div>
        {scanResults != null && (
          <div class="mt-3 text-[12px] grid gap-1 max-h-56 overflow-auto">
            {scanResults.length === 0 && <span class="text-ink-dim">No AMT devices found in range.</span>}
            {scanResults.map((r, i) => (
              <div key={i} class="flex gap-3 font-mono">
                <span class="w-40">{r.ip ?? '?'}</span>
                <span class={r.state === 2 ? 'text-good' : r.state === 1 ? 'text-warn' : 'text-ink-dim'}>{r.state === 2 ? 'activated' : r.state === 1 ? 'pre-provisioning' : 'unavailable'}</span>
                {r.ver && <span class="text-ink-dim">v{r.ver}</span>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <div class="flex justify-end">
        <button onClick={saveForm} class="h-8 px-4 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><Save size={14} /> Apply settings</button>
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
}

import { inp, btn, btnGhost, Card, Field } from '../ui'
function Toggle(p: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => p.set(!p.on)}
      class={"w-9 h-5 rounded-full relative transition-colors " + (p.on ? 'bg-accent' : 'bg-raised border border-line')}>
      <span class={"absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all " + (p.on ? 'left-[18px]' : 'left-0.5')} />
    </button>
  )
}
