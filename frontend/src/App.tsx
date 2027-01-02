import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useStaleBundle } from './useStaleBundle'

import { PwInput } from './pw'
import {LayoutDashboard, Monitor, Users, UsersRound, ScrollText, Settings, Download, ServerIcon, UserCircle, LogOut,
  Moon, Sun, Rows3, Rows4, Plug, Unplug, RefreshCw,
  Activity, ShieldCheck, Share2, Sparkles, MessageCircle} from 'lucide-preact'
import BrandMark from './BrandMark'
import BrandLockup from './BrandLockup'
import { McClient, normalizeDevices, normalizeUsers, type McDevice } from './mcclient'
import { useHashRoute } from './router'
import { NotFoundPage } from './pages/NotFound'
import { FloatingWindow } from './FloatingWindow'
import { tl, getLang, setLang, onLangChange } from './i18n'
import { ConfirmGate } from './confirmGate'
import { Palette } from './Palette'
import { DevicesPage, type Portal } from './pages/Devices'
import { DashboardPage } from './pages/Dashboard'
import { GroupsPage, type McGroup } from './pages/Groups'
import { UsersPage, type McUser } from './pages/Users'
import { SessionsPage } from './pages/Sessions'
import { PoliciesPage } from './pages/Policies'
import { SharesPage } from './pages/Shares'
import { OnboardingPage } from './pages/Onboarding'
import { EventsPage } from './pages/Events'
import { SettingsPage } from './pages/Settings'
import { ProfilePage } from './pages/Profile'
import { ServerPage } from './pages/Server'
import { DownloadsPage } from './pages/Downloads'
import { MessengerPage } from './messenger/MessengerPage'
import { messenger } from './messenger/store'

const NAV = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/devices', label: 'Devices', icon: Monitor },
  { path: '/groups', label: 'Device groups', icon: UsersRound },
  { path: '/users', label: 'Users', icon: Users },
  { path: '/sessions', label: 'Sessions', icon: Activity },
  { path: '/policies', label: 'Policies', icon: ShieldCheck },
  { path: '/shares', label: 'Shares', icon: Share2 },
  { path: '/events', label: 'Events', icon: ScrollText },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/server', label: 'Server', icon: ServerIcon },
  { path: '/downloads', label: 'Downloads', icon: Download },
  { path: '/messenger', label: 'Messenger', icon: MessageCircle },
]

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>((localStorage.getItem('mc.theme') as 'dark' | 'light') ?? 'dark')
  const [density, setDensity] = useState<'comfortable' | 'compact'>((localStorage.getItem('mc.density') as any) ?? 'comfortable')
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('mc.theme', theme) }, [theme])
  useEffect(() => { document.documentElement.dataset.density = density; localStorage.setItem('mc.density', density) }, [density])

  const route = useHashRoute('/dashboard')
  // T-x: the Getting Started card opens the wizard in-place (no route hop); the
  // #/onboarding hash route keeps working for direct links — both feed one window.
  const [wizard, setWizard] = useState(false)
  const [, bumpLang] = useState(0)
  useEffect(() => onLangChange(() => bumpLang(x => x + 1)), [])
  const [connected, setConnected] = useState(false)
  const [booting, setBooting] = useState(true) // session state not yet known — no login card flash
  const [devices, setDevices] = useState<McDevice[]>([])
  const [meshes, setMeshes] = useState<any[]>([])
  const [users, setUsers] = useState<McUser[]>([])
  const [serverName, setServerName] = useState('')
  const [serverInfo, setServerInfo] = useState<any>({})
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [staleDismissed, setStaleDismissed] = useState(false)
  const staleBundle = useStaleBundle(connected).stale
  const clientRef = useRef<McClient | null>(null)
  const gotData = useRef(false)
  const selfIdRef = useRef<string | undefined>(undefined)
  const toastTimer = useRef<any>(0)

  const toast = (s: string) => {
    setToastMsg(s || null)
    clearTimeout(toastTimer.current)
    if (s) toastTimer.current = setTimeout(() => setToastMsg(null), 3500)
  }

  useEffect(() => {
    const c = new McClient()
    clientRef.current = c
    c.onStatus = (s) => { if (s === 'lost') toast('Connection to server lost — reconnecting…') } // shell stays up; watchdog reloads if the session proves stale
    c.onAttemptFail = () => { if (!gotData.current) { setConnected(false); setBooting(false) } } // refusal closes reveal login instantly, no timer wait
    c.onReopen = () => { location.reload() } // legacy-equivalent: after a reconnect gap, reload for a clean state machine
    let poll: any = 0
    c.on('serverinfo', (m) => { setServerName(m.serverinfo?.name ?? ''); setServerInfo(m.serverinfo ?? {}) })
    // Prefer the operator-configured display name (settings.name) over the cert CN/host fallback.
    c.on('serverconfig', (m: any) => {
      if (typeof m.data === 'string' && !m.responseid) {
        try { const n = JSON.parse(m.data)?.settings?.name; if (typeof n === 'string' && n) setServerName(n) } catch { }
      }
    })
    c.send({ action: 'serverconfig' })
    c.on('userinfo', (m) => { selfIdRef.current = m.userinfo?._id })
    c.on('meshes', (m) => { setMeshes(m.meshes ?? []); c.request('nodes'); c.request('users') })
    c.on('nodes', (m) => { gotData.current = true; setDevices(normalizeDevices(m.nodes ?? {}, m.meshes ?? meshesRef.current)); setConnected(true); setBooting(false) })
    c.on('users', (m) => setUsers(normalizeUsers(m.users)))
    // Server-pushed user notifications (userbroadcast/notifyuser deliver {action:'msg',type:'notify'})
    c.on('msg', (m: any) => { if (m.type === 'notify') { if (messenger.interceptNotify(m, selfIdRef.current ?? '')) return; toast((m.title ? m.title + ': ' : '') + String(m.value ?? '')) } })
    c.on('event', (m) => {
      const e = m.event
      if (!e) return
      if (e.nodeid && (e.action === 'connected' || e.action === 'disconnected')) {
        setDevices(ds => ds.map(d => d.id === e.nodeid ? { ...d, online: e.action === 'connected', power: (e.pwr != null) ? e.pwr : d.power } : d))
      } else if (e.nodeid && (e.action === 'agentpower' || (e.action === 'power' && e.pwr != null))) {
        setDevices(ds => ds.map(d => d.id === e.nodeid ? { ...d, power: e.pwr } : d))
      } else if (e.action === 'addchange' || e.action === 'deleted' || e.action === 'meshchange' || e.action === 'userchange' || e.action === 'nodemeshchange' || e.action === 'addnode' || e.action === 'removenode' || e.newmesh || e.deletemesh) {
        c.request('meshes') // roster changed -> reconcile (meshes re-request also refreshes users)
      }
    })
    ;(async () => {
      const ok = await c.connect()
      if (!ok) { setConnected(false); setBooting(false); return }
      // 'serverinfo' is not a user-socket action (server logs "Unknown action") — the
      // welcome push carries it; nothing to request.
      c.request('meshes')
      setTimeout(() => { if (!gotData.current) { setConnected(false); setBooting(false) } }, 6000) // grace for slow welcomes; late data still upgrades
      poll = setInterval(() => { if (gotData.current) c.request('meshes') }, 60000)
    })()
    return () => { clearInterval(poll); c.close() }
  }, [])

  const meshesRef = useRef<any[]>([])
  useEffect(() => { meshesRef.current = meshes }, [meshes])

  const groups: McGroup[] = useMemo(() => meshes
    .filter(m => (m.mtype ?? 2) === 2)
    .map(m => ({
      id: m._id, name: m.name ?? m._id.split('/').pop()!, mtype: m.mtype ?? 2,
      users: Object.keys(m.links || {}).filter(k => k.startsWith('user/')).length,
      devices: devices.filter(d => d.groupId === m._id).length,
      links: m.links, agentPolicyId: m.agentPolicyId, agentPolicy: m.agentPolicy, consent: m.consent ?? 0, flags: m.flags ?? 0, expireDevs: m.expireDevs ?? 0, amt: m.amt,
    })), [meshes, users, devices])
  // User docs carry no group field — derive membership by inverting the mesh link maps.
  const usersWithGroups = useMemo(() => users.map(u => ({
    ...u, groupIds: meshes.filter(m => m.links && m.links[u.id]).map(m => m._id),
  })), [users, meshes])

  const portal: Portal = { client: clientRef.current, devices, connected, toast, selfId: selfIdRef.current }
  const refreshUsers = () => clientRef.current?.request('users')
  const refreshGroups = () => clientRef.current?.request('meshes')

  async function doLogin(user: string, pass: string) {
    const ok = await clientRef.current!.login(user, pass)
    if (ok) location.reload()
    return ok
  }

  return (
    <div class="min-h-screen bg-canvas text-ink md:flex">
      {/* Sidebar */}
      {connected && (
        <nav class="md:w-52 md:shrink-0 border-b md:border-b-0 md:border-r border-line bg-surface md:min-h-screen flex md:flex-col md:items-stretch items-center gap-1 px-3 py-2 md:py-4 overflow-x-auto">
          <div class="hidden md:flex flex-col items-center gap-1 font-semibold text-[15px] px-2 pb-4">
            <BrandMark size={60} class="text-accent-hi" />
            <span>Mesh<span class="text-accent-hi font-semibold">Central Next</span></span>
            {serverName && <span class="text-[10px] font-normal text-ink-dim leading-tight text-center">{serverName}</span>}
          </div>
          {NAV.map(n => (
            <a key={n.path} href={'#' + n.path}
              class={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] whitespace-nowrap transition-colors
                      ${route.startsWith(n.path) ? 'bg-hover text-ink font-medium' : 'text-ink-dim hover:bg-hover hover:text-ink'}`}>
              <n.icon size={15} /> {tl('nav.' + n.path.slice(1), n.label)}
            </a>
          ))}
          <div class="hidden md:block mt-auto px-2.5 pb-2 text-[10px] text-ink-dim select-none" title="Running build (git commit)">
            <span class="font-mono">{serverInfo.gitsha || '-'}</span>
          </div>
        </nav>
      )}

      <div class="flex-1 min-w-0">
        <header class="h-14 border-b border-line bg-surface flex items-center gap-3 px-4 sticky top-0 z-10">
          <span class="font-semibold text-[15px] md:hidden flex items-center gap-2"><BrandMark size={28} class="text-accent-hi" /><span>Mesh<span class="text-accent-hi font-semibold">Central Next</span></span></span>
          <span class="hidden md:block text-[15px] font-medium">{(()=>{ const n = NAV.find(v => route.startsWith(v.path)); return n ? n.label : route.startsWith('/profile') ? 'Your Account' : 'MeshCentral Next' })()}</span>
          <div class="ml-auto flex items-center gap-1.5 text-ink-dim">
          {connected && (() => { const self = users.find(u => u.id === selfIdRef.current); const disp = self?.name ?? (selfIdRef.current ?? '').split('/').pop() ?? ''
            return <span class="flex items-center gap-2 mr-2 text-[13px]">
              <a href="#/profile" class="flex items-center gap-1.5 text-ink-soft hover:text-ink" title="Your account"><UserCircle size={15} /> {disp}</a>
              <a href="/logout" class="p-1 rounded-md text-ink-dim hover:text-bad hover:bg-hover" title="Sign out of MeshCentral Next"><LogOut size={14} /></a>
            </span> })()}
            <span title={connected ? 'Connected' : booting ? 'Checking session…' : 'Not connected'} class={`p-1.5 ${connected ? 'text-ok' : booting ? 'text-ink-dim' : 'text-bad'}`}>
              {connected || booting ? <Plug size={16} /> : <Unplug size={16} />}
            </span>
            <select title="Language" class="bg-transparent text-[11px] text-ink-dim outline-none cursor-pointer" value={getLang()} onInput={(e) => setLang((e.target as HTMLSelectElement).value as any)}><option value="en">EN</option><option value="zh-CN">中文</option></select>
            <button title="Density" onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')} class="p-1.5 rounded-md hover:bg-hover hover:text-ink">
              {density === 'comfortable' ? <Rows4 size={16} /> : <Rows3 size={16} />}
            </button>
            <button title="Theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} class="p-1.5 rounded-md hover:bg-hover hover:text-ink">
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        {!connected && !booting && (
          <div class="max-w-md w-full mx-auto mt-24 p-6 rounded-card border border-line bg-surface grid gap-3">
            {/* T-y: animated brand lockup replaces the static mark+wordmark (one intro per visit —
                the SMIL is freeze-at-end and this whole block remounts on each login-card appearance) */}
            <BrandLockup class="mb-1" />
            <LoginForm onLogin={doLogin} />
          </div>
        )}
        {!connected && booting && (
          <div class="max-w-sm mx-auto mt-24 text-[13px] text-ink-dim flex items-center justify-center gap-2"><RefreshCw size={14} class="animate-spin" />Checking session…</div>
        )}

        {connected && (
          <main class="p-[var(--pad-card)]">
            {route.startsWith('/devices') && <DevicesPage portal={portal} groups={groups} />}
            {route.startsWith('/dashboard') && <DashboardPage portal={portal} groups={groups} users={users} onWizard={() => setWizard(true)} />}
            {route.startsWith('/groups') && <GroupsPage portal={portal} groups={groups} devices={devices} users={users} refresh={refreshGroups} />}
            {route.startsWith('/users') && <UsersPage portal={portal} users={usersWithGroups} groups={groups} refresh={refreshUsers} />}
            {route.startsWith('/events') && <EventsPage portal={portal} users={users} />}
            {route.startsWith('/sessions') && <SessionsPage portal={portal} users={usersWithGroups} />}
            {route.startsWith('/policies') && <PoliciesPage portal={portal} groups={meshes.map(m0 => ({ id: m0._id, name: m0.name, agentPolicyId: m0.agentPolicyId }))} />}
            {route.startsWith('/shares') && <SharesPage portal={portal} users={users.map(u => ({ id: u.id, name: u.name }))} />}
            

            
            
            
            {route.startsWith('/settings') && <SettingsPage portal={portal} />}
            {!['/dashboard','/devices','/downloads','/events','/groups','/policies','/profile','/server','/sessions','/settings','/shares','/users','/onboarding','/assistant','/news'].some(p => route.startsWith(p)) && <NotFoundPage route={route} />}
            {route.startsWith('/profile') && <ProfilePage portal={portal} selfId={selfIdRef.current} self={users.find(u => u.id === selfIdRef.current)} />}
            {route.startsWith('/server') && <ServerPage portal={portal} serverinfo={serverInfo} />}
            {route.startsWith('/downloads') && <DownloadsPage groups={groups} />}
            {route.startsWith('/messenger') && <MessengerPage portal={portal} users={users} selfId={selfIdRef.current} isAdmin={(users.find(u => u.id === selfIdRef.current)?.siteadmin ?? 0) === 0xFFFFFFFF} />}
            {/* 'Page not found.' fallback div removed: NotFoundPage (route gate above) is the single 404 surface — the div double-rendered beside it (Lawrence: stray bottom-left label) */}
          </main>
        )}
        {(wizard || route.startsWith('/onboarding')) && <FloatingWindow modal devName="Welcome" tool="Getting Started" icon={Sparkles} width="clamp(384px, 28.8vw, 552px)" height="54.6vh" onClose={() => { if (route.startsWith('/onboarding')) location.hash = '#/dashboard'; setWizard(false) }}><OnboardingPage portal={portal} groups={groups} devices={devices} /></FloatingWindow>}
          {ConfirmGate()}
          <Palette pages={NAV.map(n => ({ path: n.path, labelKey: "nav." + n.path.slice(1) }))} devices={devices.map((d: any) => ({ id: d.id ?? d._id, name: d.name }))} actions={[
          { labelKey: "act.toggleTheme", run: () => setTheme(theme === "dark" ? "light" : "dark") },
          { labelKey: "act.toggleDensity", run: () => setDensity(density === "comfortable" ? "compact" : "comfortable") },
          { labelKey: "act.logout", run: () => { location.href = "/logout" } },
        ]} />
      </div>

      {staleBundle && !staleDismissed && (
        <div class="fixed right-4 top-4 z-50 flex items-center gap-2 rounded-md border border-line bg-raised px-3 py-2 text-xs text-ink shadow-lg" role="status">
          <span>New version available — this tab is running an old build.</span>
          <button class="rounded border border-line bg-hover px-2 py-0.5 hover:text-ink" onClick={() => location.reload()}>Reload</button>
          <button class="px-1 text-ink-dim hover:text-ink" title="Dismiss" onClick={() => setStaleDismissed(true)}>✕</button>
        </div>
      )}
      {toastMsg && (
        <div class="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 rounded-md border border-line bg-raised px-4 py-2 text-[13px] shadow-lg">{toastMsg}</div>
      )}
    </div>
  )
}

function LoginForm(props: { onLogin: (u: string, p: string) => Promise<boolean> }) {
  const [u, setU] = useState('admin'); const [p, setP] = useState(''); const [err, setErr] = useState(false); const [busy, setBusy] = useState(false)
  // Rate limit policy comes from the server (GET /loginpolicy — reflects Settings.MaxInvalidLogin);
  // nothing here hard-codes attempt counts or durations.
  const [rl, setRl] = useState<{ enabled: boolean; count?: number; windowMinutes?: number; lockMinutes?: number | null; locked?: boolean; retryAfterSeconds?: number; attemptsRemaining?: number } | null>(null)
  const [lockLeft, setLockLeft] = useState(0)
  const pollPolicy = () => fetch('/loginpolicy' + (u ? '?user=' + encodeURIComponent(u) : ''), { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setRl).catch(() => {})
  useEffect(() => { pollPolicy() }, [])
  useEffect(() => {
    if (!rl?.locked) { setLockLeft(0); return }
    setLockLeft(rl.retryAfterSeconds ?? 0)
    const t = setInterval(() => setLockLeft(s => { if (s <= 1) { clearInterval(t); pollPolicy() } return Math.max(0, s - 1) }), 1000)
    return () => clearInterval(t)
  }, [rl?.locked, rl?.retryAfterSeconds])
  const locked = !!rl?.locked
  const mmss = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
  const submit = async (e: Event) => {
    e.preventDefault()
    if (locked || busy) return
    setBusy(true)
    const ok = await props.onLogin(u, p)
    setBusy(false)
    setErr(!ok)
    if (!ok) pollPolicy()
  }
  return (
    <form class="grid gap-2 text-[13px]" onSubmit={submit}>
      <input value={u} onInput={(ev) => setU((ev.target as HTMLInputElement).value)} autocomplete="username" placeholder="username"
        class="h-[var(--input-h)] px-3 rounded-md bg-raised border border-line focus:outline-none focus:border-accent" disabled={locked} />
      <PwInput cls="h-[var(--input-h)] px-3 pr-8 rounded-md bg-raised border border-line focus:outline-none focus:border-accent" value={p} setValue={setP} placeholder="password" autocomplete="current-password" />
      {locked && <div class="text-bad text-[12px]">Too many failed attempts. Locked — try again in {mmss(lockLeft)}.</div>}
      {!locked && err && <div class="text-bad text-[12px]">Login failed.{rl?.enabled && rl.attemptsRemaining != null && rl.attemptsRemaining < (rl.count ?? 0) ? ` ${rl.attemptsRemaining} of ${rl.count} attempts remaining in this ${rl.windowMinutes}-minute window.` : ''}</div>}
      <button class="h-[var(--input-h)] mt-5 rounded-md bg-accent hover:bg-accent-hi text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed" disabled={locked || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  )
}
