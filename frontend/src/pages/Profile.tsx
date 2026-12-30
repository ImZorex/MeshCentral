import { useEffect, useRef, useState } from 'preact/hooks'
import { PwInput } from '../pw'
import { UserCircle, KeyRound, ShieldCheck, QrCode, Trash2, Save, KeySquare } from 'lucide-preact'
import type { Portal } from './Devices'
import { Card, inp, btn, btnGhost } from '../ui'

function loadQrLib(): Promise<any> {
  return new Promise(res => {
    const w = window as any
    if (w.QRCode) return res(w.QRCode)
    const sc = document.createElement('script'); sc.src = '/scripts/qrcode.min.js'
    sc.onload = () => res((window as any).QRCode); sc.onerror = () => res(null)
    document.head.appendChild(sc)
  })
}


// Self-service account page: display name, email, password, two-factor enrollment.
// All verbs here act on the CURRENT session user (server enforces ownership).
export function ProfilePage(props: { portal: Portal; selfId?: string; self?: { name: string; username?: string; email: string; totp?: boolean } }) {
  const { client, toast } = props.portal
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [oldpw, setOldpw] = useState('')
  const [newpw, setNewpw] = useState('')
  const [newpw2, setNewpw2] = useState('')
  const [otp, setOtp] = useState<{ state: 'off' | 'setup' | 'on'; secret?: string; url?: string; code?: string }>({ state: 'off' })
  const qrRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (otp.state !== 'setup' || !otp.url) return
    let alive = true
    loadQrLib().then(QR => {
      if (!alive || QR == null || qrRef.current == null) { if (qrRef.current) qrRef.current.style.display = 'none'; return }
      qrRef.current.innerHTML = ''
      try { new QR(qrRef.current, { text: otp.url, width: 168, height: 168, correctLevel: (QR.CorrectLevel && QR.CorrectLevel.M) || 0 }) } catch (x) { qrRef.current.style.display = 'none' }
    })
    return () => { alive = false }
  }, [otp.state, otp.url])

  useEffect(() => {
    const u = props.self
    if (u) { setUsername(u.username ?? ''); setName(u.name ?? ''); setEmail(u.email ?? ''); if (u.totp) setOtp({ state: 'on' }) }
    setLoaded(!!u)
  }, [props.selfId, props.self?.email])

  function saveProfile() {
    if (!client || !props.selfId) return
    const off = client.on('edituser', (m: any) => { if (m.responseid === 'spa-prof') { toast(m.result === 'ok' ? 'Profile saved' : 'Save failed: ' + (m.err ?? m.result ?? '')); off() } })
    client.send({ action: 'edituser', userid: props.selfId, realname: name, email, responseid: 'spa-prof' })
    setTimeout(() => off(), 8000)
  }

  function changePassword() {
    if (!client || !oldpw || newpw.length < 6) return
    if (newpw !== newpw2) { toast('Passwords do not match'); return }
    const off = client.on('changepassword', (m: any) => {
      if (m.result === 'ok' || m.ok === true) { setOldpw(''); setNewpw(''); setNewpw2('') }
      toast(m.result === 'ok' || m.ok === true ? 'Password changed' : 'Password change failed: ' + (m.err ?? m.result ?? ''))
      off()
    })
    client.send({ action: 'changepassword', oldpass: oldpw, newpass: newpw })
    setTimeout(() => off(), 8000)
    setOldpw(''); setNewpw('')
  }

  function start2fa() {
    if (!client) return
    let got = false
    const off = client.on('otpauth-request', (m: any) => {
      got = true; off()
      if (m.secret) setOtp({ state: 'setup', secret: m.secret, url: m.url })
      else if (m.err === 2) { toast('Server login cannot be 2-step (certificate CN is not a domain name) — TOTP enrollment is unavailable here') }
      else toast('2FA request failed (otplib not installed on server?)')
    })
    client.send({ action: 'otpauth-request' })
    setTimeout(() => { if (!got) { off(); toast('No 2FA reply — the server requires a dotted certificate CN / public DNS name for two-step login (this lab cert is self-signed "un-configured")') } }, 6000)
  }
  function confirm2fa() {
    if (!client || !otp.secret || !otp.code) return
    const off = client.on('otpauth-setup', (m: any) => {
      off()
      if (m.success === true) { setOtp({ state: 'on' }); toast('Two-factor authentication enabled') }
      else { setOtp(o => ({ ...o, state: 'setup' })); toast('Code rejected — try again') }
    })
    client.send({ action: 'otpauth-setup', secret: otp.secret, code: parseInt(otp.code) })
    setTimeout(() => off(), 10000)
  }
  // T-h: setup-enforced 2FA path — if force2factor is pending for this account, the
  // server refuses non-account-security commands; probe once and auto-open enrollment.
  useEffect(() => {
    if (!client) return
    let got = false
    const off = client.on('enumusers', (m: any) => {
      if (m.responseid === '2fachk' && m.result === 'Two-factor authentication required') { got = true; off(); start2fa() }
    })
    client.send({ action: 'enumusers', responseid: '2fachk' })
    setTimeout(() => { if (!got) off() }, 4000)
    return () => off()
  }, [client])
  function disable2fa() {
    if (!client) return
    const off = client.on('otpauth-clear', () => { setOtp({ state: 'off' }); toast('Two-factor authentication removed'); off() })
    client.send({ action: 'otpauth-clear' })
    setTimeout(() => off(), 8000)
  }


  // --- API tokens (REST bearer, scoped + expiring; see rest-api.js) ---
  const SCOPES = ['devices:read', 'devices:control', 'users:read', 'users:write', 'events:read', 'server:read']
  const [toks, setToks] = useState<any[]>([])
  const [tkName, setTkName] = useState('')
  const [tkDays, setTkDays] = useState('30')
  const [tkScopes, setTkScopes] = useState<string[]>(['devices:read'])
  const [tkNew, setTkNew] = useState<string | null>(null)
  useEffect(() => {
    if (!client) return
    // T-i: page-scoped listener must live with the page (Policies pattern) — the old
    // 8s kill made late revoke/create replies land on a dead listener (stale card).
    const off = client.on('apitokens', (m: any) => { if (Array.isArray(m.tokens)) setToks(m.tokens) })
    client.send({ action: 'listapitokens' })
    const t = setInterval(() => client.send({ action: 'listapitokens' }), 15000)
    return () => { off(); clearInterval(t) }
  }, [client])
  function createToken() {
    if (!client || !tkName.trim() || !tkScopes.length) return
    const days = parseInt(tkDays) || 0
    const off = client.on('apitokencreated', (m: any) => {
      if (m.token) { setTkNew(m.token); client.send({ action: 'listapitokens' }) } else toast('Token creation failed')
      off()
    })
    client.send({ action: 'createapitoken', name: tkName.trim(), scopes: tkScopes, expires: days > 0 ? Date.now() + days * 86400000 : 0 })
    setTimeout(() => off(), 8000)
    setTkName('')
  }
  function revokeToken(id: string) { if (!client) return; client.send({ action: 'revokeapitoken', id }); client.send({ action: 'listapitokens' }); toast('Token revoked') }

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <Card title="Account" icon={<UserCircle size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
        <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Username <span class="text-bad">*</span></span>
            <input class={inp + ' text-ink-dim opacity-70'} value={username} disabled title="Username cannot be changed" />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Display name <span class="text-bad">*</span></span>
            <input class={inp} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Email <span class="text-bad">*</span></span>
            <input class={inp} value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} placeholder="you@example.com" />
          </label>
        </div>
        <div class="flex justify-end">
          <button disabled={!loaded || !name.trim() || !email.includes('@')} onClick={saveProfile}
            class={btn + " text-[13px] font-medium"}><Save size={14} /> Save profile</button>
        </div>
        </div>
      </Card>

      <Card title="Password" icon={<KeyRound size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
        <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-1"><span>Current password <span class="text-bad">*</span></span>
            <PwInput cls={inp} autocomplete="current-password" value={oldpw} setValue={setOldpw} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-1"><span>New password <span class="text-bad">*</span></span>
            <PwInput cls={inp} autocomplete="new-password" value={newpw} setValue={setNewpw} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-2"><span>Confirm new password <span class="text-bad">*</span></span>
            <PwInput cls={inp} autocomplete="new-password" value={newpw2} setValue={setNewpw2} />
          </label>
        </div>
        <div class="flex items-center justify-end gap-3 text-[12px]">
          {newpw2 !== newpw && <span class="text-bad">Passwords do not match</span>}
          <button disabled={!oldpw || newpw.length < 6 || newpw !== newpw2} onClick={changePassword}
            class={btn + " text-[13px] font-medium"}>Change password</button>
        </div>
        </div>
      </Card>

      <Card title="Two-factor authentication (TOTP)" icon={<ShieldCheck size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
        {otp.state === 'off' && (<>
          <p class="text-[13px] text-ink-dim">Enroll an authenticator app (Microsoft Authenticator, Google Authenticator, Aegis…).</p>
          <div class="flex justify-end"><button onClick={start2fa} class={btn + " text-[13px] font-medium"}><QrCode size={14} /> Set up 2FA</button></div>
        </>)}
        {otp.state === 'setup' && (<>
          <div ref={qrRef} class="mb-3 flex justify-center rounded-md border border-line bg-white p-2 self-start" aria-label="Enrollment QR code" />
          <div class="text-[11.5px] text-ink-dim mb-2">Scan with Google Authenticator / Authy / Microsoft Authenticator — the URL below is the manual fallback.</div>
          <div class="grid gap-1 text-[12px]">
            <span class="text-ink-dim">Scan this URL with your authenticator app, or enter the secret manually:</span>
            <input readonly value={otp.url ?? ''} class={inp + ' font-mono text-[12px] w-full'} onFocus={(e) => (e.target as HTMLInputElement).select()} />
            <span class="text-ink-dim">Secret (Base32)</span>
            <input readonly value={otp.secret ?? ''} class={inp + ' font-mono text-[12px]'} onFocus={(e) => (e.target as HTMLInputElement).select()} />
            <label class="grid gap-1 mt-1">Enter the 6-digit code to confirm
              <input value={otp.code ?? ''} onInput={(e) => setOtp(o => ({ ...o, code: (e.target as HTMLInputElement).value }))} placeholder="123456"
                class={inp + ' w-32 font-mono'} />
            </label>
          </div>
          <div class="flex justify-end gap-2">
            <button onClick={() => setOtp({ state: 'off' })} class={btnGhost}>Cancel</button>
            <button disabled={!otp.code || otp.code.length < 6} onClick={confirm2fa} class={btn + " text-[13px] font-medium"}>Activate 2FA</button>
          </div>
        </>)}
        {otp.state === 'on' && (
          <div class="flex items-center gap-3 text-[13px]">
            <span class="text-ok">Enabled</span>
            <button onClick={disable2fa} class="ml-auto h-7 px-2.5 rounded-md border border-bad/50 text-[12px] text-bad hover:bg-bad/10 flex items-center gap-1.5"><Trash2 size={12} /> Remove 2FA</button>
          </div>
        )}
        </div>
      </Card>

            <Card title="API Tokens" icon={<KeySquare size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
          <div class="text-[13px] text-ink-dim">Bearer tokens for the REST API (<a class="text-accent" href="/api/openapi.json" target="_blank">OpenAPI spec</a>). Only the hash is stored — save the secret now; it cannot be shown again.</div>
          {tkNew && (
            <div class="rounded-md border border-ok/40 bg-ok/5 p-2 grid gap-1">
              <span class="text-[12px] text-ok">New token — copy it now:</span>
              <input readonly value={tkNew} class={inp + ' font-mono text-[12px]'} onFocus={(e) => (e.target as HTMLInputElement).select()} />
              <div class="flex justify-end"><button class={btnGhost} onClick={() => { navigator.clipboard?.writeText(tkNew); toast('Copied'); setTkNew(null) }}>Done</button></div>
            </div>
          )}
          {toks.length > 0 && (
            <table class="text-[13px] w-full"><tbody>
              {toks.map((t: any) => (
                <tr class="border-b border-line/40">
                  <td class="py-1 pr-2">{t.name}</td>
                  <td class="py-1 pr-2 text-[12px] text-ink-dim">{(t.scopes || []).join(', ')}</td>
                  <td class="py-1 pr-2 text-[12px] text-ink-dim">{t.expires === 0 ? 'no expiry' : new Date(t.expires).toLocaleDateString('en-GB')}</td>
                  <td class="py-1 pr-2 text-[12px] text-ink-dim">{t.lastuse ? 'used ' + new Date(t.lastuse).toLocaleDateString('en-GB') : 'never used'}</td>
                  <td class="py-1 text-right"><button onClick={() => revokeToken(t.id)} class="h-7 px-2 rounded-md border border-bad/50 text-bad hover:bg-bad/10 text-[12px] inline-flex items-center gap-1"><Trash2 size={13} />Revoke</button></td>
                </tr>
              ))}
            </tbody></table>
          )}
          <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
            <label class="grid gap-1 text-[12px] text-ink-dim"><span>Name <span class="text-bad">*</span></span>
              <input class={inp} value={tkName} onInput={(e) => setTkName((e.target as HTMLInputElement).value)} placeholder="ci-pipeline" /></label>
            <label class="grid gap-1 text-[12px] text-ink-dim"><span>Valid for (days, 0 = forever)</span>
              <input class={inp} type="number" min="0" max="3650" value={tkDays} onInput={(e) => setTkDays((e.target as HTMLInputElement).value)} /></label>
          </div>
          <div class="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            {SCOPES.map((sc) => (
              <label class="flex items-center gap-1.5 text-ink-dim"><input type="checkbox" checked={tkScopes.includes(sc)} onChange={() => setTkScopes((v: string[]) => v.includes(sc) ? v.filter(x => x !== sc) : [...v, sc])} />{sc}</label>
            ))}
          </div>
          <div class="flex justify-end"><button disabled={!tkName.trim() || !tkScopes.length} onClick={createToken} class={btn + ' text-[13px] font-medium'}><KeySquare size={14} /> Create token</button></div>
        </div>
      </Card>
    </div>
  )
}
