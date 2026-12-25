// MeshCentral control-socket client for the SPA (protocol source: meshctrl.js + live sniff).
// Auth: cookie session via POST /login; data: WebSocket control.ashx with JSON {action,...} frames.

export interface McDevice {
  id: string
  name: string
  group: string
  groupId: string
  os: string
  ip: string
  online: boolean
  power: number
  icon: number
  tags?: string
  desc?: string
  agentId: number
  amt?: number // node.intelamt.state: 1=pre-provisioning, 2=activated (CCM bit in intelamt.flags)
  amtflags?: number // node.intelamt.flags: bit 2 = CCM active, bit 4 = ACM active
  consent?: number // per-node user-consent bitmask; server ORs group/
  connBits?: number // node.conn bitmask: 1=agent ws, 2=CIRA, 4=AMT routable
  raw?: any // original node doc for the Columns picker (wsc, users, IPs…)domain policy at session start
}

export interface McServerInfo { name?: string; port?: number; mpsport?: number }

type Handler = (msg: any) => void

export class McClient {
  private ws: WebSocket | null = null
  private handlers = new Map<string, Set<Handler>>()
  private closing = false
  private outbox: string[] = []
  private retry = 0
  private welcomed = false
  private welcomedOnce = false
  private welcomeTimer: any = 0
  /** 'lost' | 'restored' — mirrors the legacy footer connection state */
  onStatus: ((s: 'lost' | 'restored') => void) | null = null
  /** called after a successful RE-connect (not the first open) so the app can re-request data */
  onReopen: (() => void) | null = null
  /** called on every failed connect attempt (refusal close), event-driven — for login-gate reveal */
  onAttemptFail: (() => void) | null = null

  on(action: string, fn: Handler) {
    if (!this.handlers.has(action)) this.handlers.set(action, new Set())
    this.handlers.get(action)!.add(fn)
    return () => { this.handlers.get(action)!.delete(fn) }
  }

  async login(user: string, pass: string): Promise<boolean> {
    const form = new URLSearchParams({ username: user, password: pass })
    const r = await fetch('/login', { method: 'POST', body: form, credentials: 'include' })
    const html = await r.text()
    // login failure renders the page with messageid 112; success redirects (204/opaquetext via proxy 302->200 root)
    if (/messageid\s*=\s*'?112'?/.test(html)) return false
    return true
  }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'

    this.ws = new WebSocket(`${proto}://${location.host}/control.ashx`)
    this.ws.onopen = () => {
      this.retry = 0
      // A "reopen" worth reloading for = our PROVEN session came back after a gap.
      // (Refused pre-login sockets also open at handshake level — never treat those as reopens.)
      const reopen = this.everOpened && this.welcomedOnce
      this.everOpened = true
      const st = this.ws!
      for (const s of this.outbox.splice(0)) { try { st.send(s) } catch { /* will requeue on next close */ } }
      if (reopen) {
        if (this.onStatus) this.onStatus('restored')
        if (this.onReopen) this.onReopen()
      }
      // Welcome watchdog: an open socket that never pushes serverinfo means our session was
      // invalidated (typical after a server restart) — reload once so the login gate renders
      // instead of looping silent reconnects forever.
      this.welcomed = false
      clearTimeout(this.welcomeTimer)
      if (this.welcomedOnce) { // stale-session rescue only; first connect is App's job (its own gate)
        this.welcomeTimer = setTimeout(() => {
          if (!this.welcomed && !this.closing && this.ws === st) { this.closing = true; try { st.close() } catch { } location.reload() }
        }, 6000)
      }
    }
    this.ws.onmessage = (e) => {
      let m: any
      try { m = JSON.parse(String(e.data)) } catch { return }
      if (m && typeof m.action === 'string') {
        if (m.action === 'serverinfo') { this.welcomed = true; this.welcomedOnce = true }
        for (const fn of this.handlers.get(m.action) ?? []) fn(m)
        for (const fn of this.handlers.get('*') ?? []) fn(m)
      }
    }
    this.ws.onclose = () => { if (!this.closing) this.scheduleReconnect() }
    this.ws.onerror = () => { /* onclose follows and schedules the retry */ }
    return new Promise<boolean>((resolve) => {
      const w = this.ws!
      if (w.readyState === 1) { resolve(true); return }
      const ok = w.onopen
      w.onopen = (e) => { if (ok) ok.call(w, e as any); resolve(true) }
      const oc = w.onclose
      w.onclose = (e) => { if (oc) oc.call(w, e as any); resolve(false) } // refusal closes must settle the promise too
      w.onerror = () => resolve(false)
    })
  }
  private everOpened = false
  private scheduleReconnect() {
    if (this.closing) return
    if (this.onAttemptFail) this.onAttemptFail()
    // Pre-login the server rightly refuses unauthenticated sockets; looping 'lost' toasts
    // on the login page are noise. Only announce after a session was once established.
    if (this.onStatus && this.welcomedOnce) this.onStatus('lost')
    // Pre-login refusals: stop hammering after a few tries; the post-login reload starts fresh.
    if (!this.welcomedOnce && this.retry > 4) return
    const wait = Math.min(15000, 1000 * Math.pow(2, this.retry++))
    setTimeout(() => { if (!this.closing) this.connect().catch(() => { /* retries via onclose */ }) }, wait)
  }

  send(obj: any) {
    const s = JSON.stringify(obj)
    if (this.ws && this.ws.readyState === 1) this.ws.send(s)
    else if (this.outbox.length < 100) this.outbox.push(s) // queue until the socket is back (legacy parity: no silent command loss)
  }
  request(action: string, extra: any = {}) { this.send({ action, responseid: 'spa', ...extra }) }
  close() { this.closing = true; this.ws?.close() }
}

// devices message normalization: {action:'devices'|'nodes', nodes: {meshid: [node...]}, meshes:[...]}
export function normalizeDevices(nodesByMesh: Record<string, any[]>, meshes: any[]): McDevice[] {
  const meshName = (id: string) => meshes.find(m => m._id === id)?.name ?? id.split('/').pop()?.slice(0, 8) ?? '?'
  const out: McDevice[] = []
  for (const [meshid, list] of Object.entries(nodesByMesh)) {
    for (const n of list ?? []) {
      out.push({
        id: n._id,
        name: n.name ?? n.rname ?? 'unknown',
        group: meshName(meshid),
        groupId: meshid,
        os: n.osdesc ?? (n.agent?.id === 17 ? 'Android' : n.agent?.id === 1 ? 'Windows' : '?'),
        ip: n.ip ?? n.host ?? '',
        online: ((n.conn ?? 0) & 3) !== 0, // agent-ws (1) OR live CIRA (2); pwr bit alone is not "connected"
        power: n.pwr ?? 0,
        icon: n.icon ?? 0,
        tags: Array.isArray(n.tags) ? n.tags.join(', ') : (typeof n.tags == 'string' ? n.tags : ''),
        desc: n.desc ?? '',
        agentId: n.agent?.id ?? -1,
        amt: n.intelamt?.state ?? 0,
        amtflags: n.intelamt?.flags ?? 0,
        connBits: n.conn ?? 0,
        raw: n,
        consent: typeof n.consent === 'number' ? n.consent : undefined,
      })
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

// {action:'users'} -> normalized (response may be a map keyed by userid OR an array)
export function normalizeUsers(msgUsers: any): Array<{ id: string; name: string; username: string; email: string; siteadmin: number | null; disabled: boolean; groupIds: string[] }> {
  const arr: any[] = Array.isArray(msgUsers) ? msgUsers : Object.values(msgUsers ?? {})
  return arr
    .filter(u => u && typeof u._id === 'string' && u._id.startsWith('user/'))
    .map(u => ({
      id: u._id,
      username: (typeof u.name === 'string' ? u.name : u._id.split("/").pop()),
      name: u.realname ?? u.name ?? u._id.split("/").pop(),
      email: u.email ?? '',
      siteadmin: typeof u.siteadmin === 'number' ? u.siteadmin : null,
      disabled: !!u.disabled, totp: u.otp === 1,
      groupIds: Array.isArray(u.meshid) ? u.meshid : (typeof u.meshid === 'string' ? [u.meshid] : []),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// Uniform 24-char lowercase-hex session/tunnel identifier (WebCrypto entropy).
export function hexId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}
