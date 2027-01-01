import { useEffect, useRef, useState } from 'preact/hooks'
import { tl } from '../i18n'
import { UsersRound, Link2, RadioTower, PartyPopper, Copy, Check } from 'lucide-preact'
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

  // T-x: the current step index for the progress rail (stepOf semantics match the badges)
  const rail = [0, 1, 2, 3].map(n => stepOf(n + 1))

  return (
    <div class="grid gap-[var(--gap)] max-w-3xl ob-wiz">
      <style>{`
        @keyframes wizIn { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }
        .ob-wiz > * { opacity: 0; animation: wizIn .5s cubic-bezier(.22,1,.36,1) forwards; }
        .ob-wiz > *:nth-child(1) { animation-delay: 40ms } .ob-wiz > *:nth-child(2) { animation-delay: 90ms }
        .ob-wiz > *:nth-child(3) { animation-delay: 170ms } .ob-wiz > *:nth-child(4) { animation-delay: 250ms }
        .ob-wiz > *:nth-child(5) { animation-delay: 330ms } .ob-wiz > *:nth-child(6) { animation-delay: 410ms }
        @keyframes obFly { from { transform: translate(-60px, 60px) scale(.6) rotate(10deg); opacity: 0; } 30% { opacity: 1; } to { transform: none; opacity: 1; } }
        @keyframes obTrail { from { stroke-dashoffset: 0; opacity: .7; } to { stroke-dashoffset: -14; opacity: 0; } }
        .ob-fly { animation: obFly 1s cubic-bezier(.22,1,.36,1) .15s both; }
        .ob-fly .trail { animation: obTrail 1.1s ease-out .35s both; }
      `}</style>
      <div class="flex flex-col items-center gap-1.5 pt-1 pb-1">
        <div class="flex items-center gap-3 flex-wrap justify-center">
          <span class="block overflow-hidden" style={{ width: 68, height: 68 }}>
            <svg class="ob-fly text-accent-hi" width="68" height="68" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path class="trail" d="M2.5 21.5 L8 16" stroke-dasharray="4 3" />
              <path class="trail" d="M5 21 L10.5 15.5" stroke-dasharray="4 3" />
              <path d="M21 3 L10.8 13.2" />
              <path d="M21 3 L14.6 21 L10.8 13.2 L3 9.4 Z" />
            </svg>
          </span>
          <span class="text-[44px] font-semibold tracking-tight text-warn leading-none">Getting Started</span>
        </div>
        <div class="text-[12.5px] text-ink-dim">Create a group, invite your first device, watch it come online.</div>
      </div>

      {/* T-x: live progress rail — fills segment by segment as steps complete */}
      <div class="ob-rail flex items-center gap-1.5" aria-label="wizard progress">
        {rail.map((st, i) => st === 'now'
          ? <span key={i} class="w-[18px] h-[18px] shrink-0 rounded-full border-2 border-accent text-accent-hi text-[9px] font-semibold inline-flex items-center justify-center animate-pulse tabular-nums" title={tl('onboard.step', 'Step') + ' ' + (i + 1)}>{i + 1}</span>
          : <i key={i} class={'block h-1 flex-1 rounded-full transition-colors duration-500 ' + (st === 'done' ? 'bg-accent' : 'bg-line')} />)}
        <span class="text-[11px] text-ink-dim ml-2 tabular-nums">{Math.min(step, 4)} / 4</span>
      </div>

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
