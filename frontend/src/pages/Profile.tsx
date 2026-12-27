import { useEffect, useState } from 'preact/hooks'
import { PwInput } from '../pw'
import { UserCircle, KeyRound, ShieldCheck, QrCode, Trash2, Save } from 'lucide-preact'
import type { Portal } from './Devices'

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
  function disable2fa() {
    if (!client) return
    const off = client.on('otpauth-clear', () => { setOtp({ state: 'off' }); toast('Two-factor authentication removed'); off() })
    client.send({ action: 'otpauth-clear' })
    setTimeout(() => off(), 8000)
  }

  return (
    <div class="grid gap-[var(--gap)] max-w-3xl">
      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <div class="px-4 py-2.5 border-b border-line font-medium text-[13px] flex items-center gap-2"><UserCircle size={14} class="text-accent-hi" /> Account</div>
        <div class="px-4 py-3 grid gap-3">
        <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Username <span class="invisible">*</span></span>
            <input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink-dim opacity-70" value={username} disabled title="Username cannot be changed" />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Display name <span class="text-bad">*</span></span>
            <input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim"><span>Email <span class="text-bad">*</span></span>
            <input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} placeholder="you@example.com" />
          </label>
        </div>
        <div class="flex justify-end">
          <button disabled={!loaded || !name.trim() || !email.includes('@')} onClick={saveProfile}
            class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium flex items-center gap-1.5"><Save size={14} /> Save profile</button>
        </div>
        </div>
      </div>

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <div class="px-4 py-2.5 border-b border-line font-medium text-[13px] flex items-center gap-2"><KeyRound size={14} class="text-accent-hi" /> Password</div>
        <div class="px-4 py-3 grid gap-3">
        <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-1"><span>Current password <span class="text-bad">*</span></span>
            <PwInput autocomplete="current-password" value={oldpw} setValue={setOldpw} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-1"><span>New password <span class="text-bad">*</span></span>
            <PwInput autocomplete="new-password" value={newpw} setValue={setNewpw} />
          </label>
          <label class="grid gap-1 text-[12px] text-ink-dim col-start-2"><span>Confirm new password <span class="text-bad">*</span></span>
            <PwInput autocomplete="new-password" value={newpw2} setValue={setNewpw2} />
          </label>
        </div>
        <div class="flex items-center justify-end gap-3 text-[12px]">
          {newpw2 !== newpw && <span class="text-bad">Passwords do not match</span>}
          <button disabled={!oldpw || newpw.length < 6 || newpw !== newpw2} onClick={changePassword}
            class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium">Change password</button>
        </div>
        </div>
      </div>

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <div class="px-4 py-2.5 border-b border-line font-medium text-[13px] flex items-center gap-2"><ShieldCheck size={14} class="text-accent-hi" /> Two-factor authentication (TOTP)</div>
        <div class="px-4 py-3 grid gap-3">
        {otp.state === 'off' && (<>
          <p class="text-[13px] text-ink-dim">Enroll an authenticator app (Microsoft Authenticator, Google Authenticator, Aegis…).</p>
          <div class="flex justify-end"><button onClick={start2fa} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><QrCode size={14} /> Set up 2FA</button></div>
        </>)}
        {otp.state === 'setup' && (<>
          <div class="grid gap-1 text-[12px]">
            <span class="text-ink-dim">Scan this URL with your authenticator app, or enter the secret manually:</span>
            <input readonly value={otp.url ?? ''} class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line font-mono text-[12px] w-full" onFocus={(e) => (e.target as HTMLInputElement).select()} />
            <span class="text-ink-dim">Secret (Base32)</span>
            <input readonly value={otp.secret ?? ''} class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line font-mono text-[12px]" onFocus={(e) => (e.target as HTMLInputElement).select()} />
            <label class="grid gap-1 mt-1">Enter the 6-digit code to confirm
              <input value={otp.code ?? ''} onInput={(e) => setOtp(o => ({ ...o, code: (e.target as HTMLInputElement).value }))} placeholder="123456"
                class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] w-32 font-mono" />
            </label>
          </div>
          <div class="flex justify-end gap-2">
            <button onClick={() => setOtp({ state: 'off' })} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
            <button disabled={!otp.code || otp.code.length < 6} onClick={confirm2fa} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium">Activate 2FA</button>
          </div>
        </>)}
        {otp.state === 'on' && (
          <div class="flex items-center gap-3 text-[13px]">
            <span class="text-ok">Enabled</span>
            <button onClick={disable2fa} class="ml-auto h-7 px-2.5 rounded-md border border-bad/50 text-[12px] text-bad hover:bg-bad/10 flex items-center gap-1.5"><Trash2 size={12} /> Remove 2FA</button>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
