import { useEffect, useRef, useState } from 'preact/hooks'
import { Sparkles, UsersRound, Link2, RadioTower, PartyPopper, Copy, Check } from 'lucide-preact'
import type { Portal } from './Devices'
import { Card, btn, btnGhost } from '../ui'

// P4: guided onboarding — group -> invite link -> first device online -> done.
// Steps complete idempotently; progress persists in localStorage (mc.onboard).
interface Dev { id: string; name?: string; online?: boolean }

const VKEY = 'mc.onboard.v'
function load(): number { try { return +(localStorage.getItem(VKEY) || '0') || 0 } catch (x) { return 0 } }
function save(n: number) { try { localStorage.setItem(VKEY, String(n)) } catch (x) { } }

export function OnboardingPage(props: { portal: Portal; groups: { id: string; name: string }[]; devices: Dev[] }) {
  const { client, toast } = props.portal
  const [step, setStep] = useState(load())
  const [gName, setGName] = useState('My devices')
  const [invUrl, setInvUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const echo = useRef(false)

  useEffect(() => { if (!client) return; echo.current = false }, [client])
  useEffect(() => { save(step) }, [step])

  const groups = props.groups || []
  const devices = props.devices || []
  const onlineCount = devices.filter(d => d.online).length
  const doneDevices = onlineCount > 0

  // step 3 auto-advances once any agent connects
  useEffect(() => { if (doneDevices && step === 2) setStep(3) }, [doneDevices, step])

  function createGroup() {
    if (!client) return
    const off = client.on('meshes', () => { off(); const g = (props.groups || []).find(x => x.name === gName.trim()); toast(g ? 'Group ready' : 'Creating… group will appear shortly'); setStep(Math.max(step, 1)) })
    client.send({ action: 'createmesh', meshname: gName.trim(), meshtype: 2, responseid: 'spa-ob' })
    setTimeout(() => { off(); setStep(Math.max(step, 1)) }, 2500)
  }
  function makeInvite() {
    if (!client || !groups.length) return
    const code = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6)
    const g = groups[0]
    echo.current = true
    const off = client.on('event', () => { })
    client.send({ action: 'editmesh', meshid: g.id, invite: { codes: [code], flags: 0, ag: 0 }, responseid: 'spa-ob' })
    setTimeout(() => {
      off()
      setInvUrl(location.origin + '/agentinvite?inv=' + code)
      setStep(Math.max(step, 2))
      client.send({ action: 'meshes' })
    }, 2500)
  }
  function copy() {
    if (!invUrl) return
    try { navigator.clipboard?.writeText(invUrl); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch (x) { toast('Copy blocked — select manually') }
  }

  const stepOf = (n: number) => (step >= n ? 'done' : step === n - 1 ? 'now' : 'todo')
  const badge = (n: number) => {
    const st = stepOf(n)
    return st === 'done'
      ? <span class="flex items-center justify-center w-6 h-6 rounded-full bg-ok/15 text-ok"><Check size={14} /></span>
      : <span class={'flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold ' + (st === 'now' ? 'bg-accent text-white' : 'bg-raised text-ink-dim border border-line')}>{n + 1}</span>
  }

  return (
    <div class="grid gap-[var(--gap)] max-w-3xl">
      <div class="flex items-center gap-2 text-[13px] text-ink-dim"><Sparkles size={15} class="text-accent-hi" /> Get your first device managed in three steps.</div>

      <Card title="1 · Create a device group" icon={<UsersRound size={14} class="text-accent-hi" />}>
        <div class="flex items-center gap-2">
          {badge(0)}
          <input class="flex-1 h-[var(--input-h)] px-3 rounded-md bg-raised border border-line text-[13px] outline-none focus:border-accent" value={gName} disabled={step >= 1} onInput={(e) => setGName((e.target as HTMLInputElement).value)} />
          {!(step >= 1) && <button class={btn} disabled={!gName.trim()} onClick={createGroup}>Create group</button>}
          {step >= 1 && <span class="text-[12px] text-ink-dim">{groups.length} group(s) on this server</span>}
        </div>
      </Card>

      <Card title="2 · Invite your first device" icon={<Link2 size={14} class="text-accent-hi" />}>
        <div class="grid gap-2">
          <div class="flex items-center gap-2">
            {badge(1)}
            <button class={btnGhost} disabled={!groups.length || !(step >= 1)} onClick={makeInvite}>Generate invitation link</button>
            <span class="text-[12px] text-ink-dim">Opens a one-click installer on any OS (Windows · Linux · macOS)</span>
          </div>
          {invUrl !== '' && (
            <div class="flex items-center gap-2 pl-8">
              <code class="flex-1 truncate px-2 py-1 rounded bg-raised border border-line text-[12px]">{invUrl}</code>
              <button class="p-1.5 rounded-md hover:bg-hover" onClick={copy}>{copied ? <Check size={14} class="text-ok" /> : <Copy size={14} />}</button>
              <a class={btnGhost} href={invUrl} target="_blank" rel="noreferrer">Open</a>
            </div>)}
        </div>
      </Card>

      <Card title="3 · Wait for it to connect" icon={<RadioTower size={14} class="text-accent-hi" />}>
        <div class="flex items-center gap-2">
          {badge(2)}
          <span class="text-[13px]">{onlineCount > 0 ? <span class="text-ok">{onlineCount} device(s) online</span> : <span class="text-ink-dim">Waiting for the first agent… this updates automatically.</span>}</span>
          <span class={'ml-2 w-2 h-2 rounded-full ' + (onlineCount > 0 ? 'bg-ok' : 'bg-warn animate-pulse')} />
        </div>
      </Card>

      <Card title="You are set" icon={<PartyPopper size={14} class="text-accent-hi" />}>
        <div class="flex items-center gap-2">
          {badge(3)}
          <span class="text-[12px] text-ink-dim">From here: Devices for remote control · Shares for guest links · Console for scripting.</span>
          <a href="#/devices" class={btn}>Go to devices</a>
        </div>
      </Card>
    </div>
  )
}
