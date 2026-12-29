import { useEffect, useState } from 'preact/hooks'
import { Share2, KeyRound, Plus, Trash2, ExternalLink, Copy } from 'lucide-preact'
import type { Portal } from './Devices'
import { Card, inp, btn, btnGhost } from '../ui'

// P3g: admin center for guest-share links, scoped login tokens (one-time links) and chat launcher.
// Server: allDeviceShares (new), loginTokens (existing), deviceShares/removeDeviceShare, meshmessenger.
interface ShareDoc { _id: string; nodeid: string; guestName?: string; expire?: number; url?: string; publicid?: string }
interface LoginToken { _id: string; name: string; expire: number; tokenUser?: string }

const fmtD = (ms?: number) => ms == null || ms === 0 ? 'never' : ms < 1e6 ? '+' + ms + ' min' : ms > 1e12 ? new Date(ms / 1000).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function SharesPage(props: { portal: Portal; users: { id: string; name: string }[] }) {
  const { client, toast } = props.portal
  const [shares, setShares] = useState<ShareDoc[]>([])
  const [tokens, setTokens] = useState<LoginToken[]>([])
  const [tokName, setTokName] = useState('')
  const [tokMins, setTokMins] = useState('60')
  const [newShare, setNewShare] = useState<{ open: boolean; nodeid: string; guest: string; mins: string }>({ open: false, nodeid: '', guest: '', mins: '60' })
  const [nodes, setNodes] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (!client) return
    const offS = client.on('allDeviceShares', (m: any) => { if (Array.isArray(m.shares)) setShares(m.shares) })
    const offSg = client.on('deviceShares', (m: any) => { if (m.nodeid === '__all__' && m.shares) setShares(Object.values(m.shares).map((s: any) => ({ ...s, nodeid: m.nodeid }))) })
    const offRm = client.on('removeDeviceShare', (m: any) => { if (m.responseid === 'spa-sh') { toast('Share revoked'); client.send({ action: 'allDeviceShares' }) } })
    const offT = client.on('loginTokens', (m: any) => { if (Array.isArray(m.loginTokens)) setTokens(m.loginTokens.filter((x: any) => (x.name ?? x.tokenUser) != null).map((x: any) => ({ ...x, name: x.name ?? x.tokenUser }))) })
    const offN = client.on('nodes', (m: any) => { if (Array.isArray(m.nodes)) setNodes(m.nodes.map((n: any) => ({ id: n._id, name: n.name }))) })
    client.send({ action: 'allDeviceShares' })
    client.send({ action: 'loginTokens' })
    client.send({ action: 'nodes' })
    const t = setInterval(() => client.send({ action: 'allDeviceShares' }), 15000)
    return () => { offS(); offSg(); offRm(); offT(); offN(); clearInterval(t) }
  }, [client])

  function revoke(s: ShareDoc) {
    if (!client || !s.nodeid) return
    const off = client.on('removeDeviceShare', (m: any) => { if (m.responseid === 'spa-sh') off() })
    client.send({ action: 'removeDeviceShare', nodeid: s.nodeid, publicid: s.publicid, responseid: 'spa-sh' })
    setTimeout(() => off(), 6000)
  }
  function createShare() {
    if (!client || !newShare.nodeid || !newShare.guest.trim()) return
    const off = client.on('createDeviceShareLink', (m: any) => {
      if (m.responseid !== 'spa-share') return; off()
      if (m.result === 'ok' || m.url) { toast('Share link created'); client.send({ action: 'allDeviceShares' }) } else toast('Share failed: ' + (m.result ?? ''))
    })
    client.send({ action: 'createDeviceShareLink', nodeid: newShare.nodeid, guestname: newShare.guest.trim(), expire: (+newShare.mins || 60), p: 1, consent: 0, responseid: 'spa-share' })
    setTimeout(() => off(), 8000)
    setNewShare({ ...newShare, open: false })
  }
  function addToken() {
    if (!client || !tokName.trim()) return
    const off = client.on('createLoginToken', (m: any) => { off(); if (m.tokenPass != null) { try { navigator.clipboard?.writeText(m.tokenPass); toast('Token created + copied to clipboard (shown once)') } catch (x) { toast('Token created') } } else toast('Token create failed: ' + (m.result ?? '')); setTimeout(() => { setTokens([]); client.send({ action: 'loginTokens' }) }, 600) })
    client.send({ action: 'createLoginToken', name: tokName.trim(), expire: Math.round((Date.now() + (+tokMins || 60) * 60000) / 1000) })
    setTimeout(() => off(), 8000)
    setTokName('')
  }
  function dropToken(t: LoginToken) {
    if (!client) return
client.send({ action: 'loginTokens', remove: [t.tokenUser ?? t.name] })
    toast('Token removed'); setTimeout(() => { client.send({ action: 'loginTokens' }); setTokens([]) }, 800)
  }
  function chatWith(uid: string) {
    if (!client) return
    client.send({ action: 'meshmessenger', userid: uid }) // server pushes a chat invite to the target
    try { window.open('/messenger?userid=' + encodeURIComponent(uid), 'mcchat', 'width=520,height=640') } catch (x) { toast('Messenger window blocked') }
    toast('Chat invite sent — messenger window opening')
  }

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <Card title="Guest sharing" icon={<Share2 size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
          <table class="text-[13px] w-full">
            <thead><tr class="text-left text-[12px] text-ink-dim border-b border-line">
              <th class="px-2 font-medium">Guest</th><th class="px-2 font-medium">Device</th><th class="px-2 font-medium">Expires</th><th class="px-2 font-medium" /></tr></thead>
            <tbody>
              {shares.map(s => (
                <tr key={s._id ?? (s.nodeid + (s.publicid||''))} class="border-b border-line/40">
                  <td class="px-2 py-1.5">{s.guestName ?? '—'}</td>
                  <td class="px-2 py-1.5 font-mono text-[12px]">{(s.nodeid || '').slice(-8)}</td>
                  <td class="px-2 py-1.5 text-[12px] text-ink-dim">{fmtD(s.expire)}</td>
                  <td class="px-2 py-1.5 text-right whitespace-nowrap">
                    {s.url != null && <button class="p-1.5 rounded-md hover:bg-raised" title="Copy share link" onClick={() => { navigator.clipboard?.writeText(s.url as string); toast('Link copied') }}><Copy size={13} /></button>}
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Revoke share" onClick={() => revoke(s)}><Trash2 size={13} /></button>
                  </td>
                </tr>))}
              {shares.length === 0 && <tr><td colspan={4} class="p-5 text-center text-ink-dim">No active guest shares.</td></tr>}
            </tbody>
          </table>
          <div class={newShare.open ? 'flex items-center gap-2' : 'hidden'}>
            <select class={inp} value={newShare.nodeid} onInput={(e) => setNewShare({ ...newShare, nodeid: (e.target as HTMLSelectElement).value })}>
              <option value="">Device…</option>{nodes.map(n => <option value={n.id}>{n.name}</option>)}
            </select>
            <input class={inp + ' w-40'} placeholder="Guest name" value={newShare.guest} onInput={(e) => setNewShare({ ...newShare, guest: (e.target as HTMLInputElement).value })} />
            <input class={inp + ' w-20'} title="Minutes" value={newShare.mins} onInput={(e) => setNewShare({ ...newShare, mins: (e.target as HTMLInputElement).value })} />
            <button class={btn} onClick={createShare}>Create</button>
          </div>
          <div class="flex justify-end">
            <button class={btnGhost} onClick={() => setNewShare({ ...newShare, open: !newShare.open })}><Plus size={14} /> New share</button>
          </div>
        </div>
      </Card>

      <Card title="Scoped API tokens (one-time links)" icon={<KeyRound size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
          <table class="text-[13px] w-full">
            <thead><tr class="text-left text-[12px] text-ink-dim border-b border-line"><th class="px-2 font-medium">Name</th><th class="px-2 font-medium">Expires</th><th class="px-2 font-medium" /></tr></thead>
            <tbody>
              {tokens.map(t => (
                <tr key={t._id} class="border-b border-line/40">
                  <td class="px-2 py-1.5 font-mono text-[12px]">{t.name}</td>
                  <td class="px-2 py-1.5 text-[12px] text-ink-dim">{fmtD(t.expire)}</td>
                  <td class="px-2 py-1.5 text-right"><button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Revoke token" onClick={() => dropToken(t)}><Trash2 size={13} /></button></td>
                </tr>))}
              {tokens.length === 0 && <tr><td colspan={3} class="p-5 text-center text-ink-dim">No API tokens. Tokens are scoped login links for the REST API — created here or via meshctrl.</td></tr>}
            </tbody>
          </table>
          <div class="flex items-center gap-2">
            <input class={inp + ' flex-1'} placeholder="token name" value={tokName} onInput={(e) => setTokName((e.target as HTMLInputElement).value)} />
            <input class={inp + ' w-20'} title="Validity minutes" value={tokMins} onInput={(e) => setTokMins((e.target as HTMLInputElement).value)} />
            <button disabled={!tokName.trim()} class={btn} onClick={addToken}>Issue token</button>
          </div>
        </div>
      </Card>

      <Card title="Chat launcher" icon={<ExternalLink size={14} class="text-accent-hi" />}>
        <div class="grid gap-2">
          <div class="text-[12px] text-ink-dim">Opens the messenger between you and a user, using the server-side chat invite. Full embedded chat lands with the messenger rip-out (3h).</div>
          {props.users.filter(u => u.id).slice(0, 50).map(u => (
            <div key={u.id} class="flex items-center gap-2 text-[13px]">
              <span class="flex-1 truncate">{u.name}</span>
              <button class={btnGhost} onClick={() => chatWith(u.id)}><MessageIcon /> Chat</button>
            </div>))}
        </div>
      </Card>
    </div>
  )
}
function MessageIcon() { return <ExternalLink size={13} /> }
