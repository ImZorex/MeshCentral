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
}

export interface McServerInfo { name?: string; port?: number; mpsport?: number }

type Handler = (msg: any) => void

export class McClient {
  private ws: WebSocket | null = null
  private handlers = new Map<string, Set<Handler>>()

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
    this.ws.onmessage = (e) => {
      let m: any
      try { m = JSON.parse(String(e.data)) } catch { return }
      if (m && typeof m.action === 'string') {
        for (const fn of this.handlers.get(m.action) ?? []) fn(m)
        for (const fn of this.handlers.get('*') ?? []) fn(m)
      }
    }
    return new Promise<boolean>((resolve) => {
      this.ws!.onopen = () => resolve(true)
      this.ws!.onerror = () => resolve(false)
    })
  }

  send(obj: any) { this.ws?.send(JSON.stringify(obj)) }
  request(action: string, extra: any = {}) { this.send({ action, responseid: 'spa', ...extra }) }
  close() { this.ws?.close() }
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
        online: (n.conn ?? 0) === 1,
        power: n.pwr ?? 0,
        icon: n.icon ?? 0,
        tags: Array.isArray(n.tags) ? n.tags.join(', ') : (typeof n.tags == 'string' ? n.tags : ''),
        desc: n.desc ?? '',
        agentId: n.agent?.id ?? -1,
        amt: n.intelamt?.state ?? 0,
      })
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

// {action:'users'} -> normalized (response may be a map keyed by userid OR an array)
export function normalizeUsers(msgUsers: any): Array<{ id: string; name: string; email: string; siteadmin: number | null; disabled: boolean; groupIds: string[] }> {
  const arr: any[] = Array.isArray(msgUsers) ? msgUsers : Object.values(msgUsers ?? {})
  return arr
    .filter(u => u && typeof u._id === 'string' && u._id.startsWith('user/'))
    .map(u => ({
      id: u._id,
      name: u.name ?? u._id.split('/').pop(),
      email: u.email ?? '',
      siteadmin: typeof u.siteadmin === 'number' ? u.siteadmin : null,
      disabled: !!u.disabled,
      groupIds: Array.isArray(u.meshid) ? u.meshid : (typeof u.meshid === 'string' ? [u.meshid] : []),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
