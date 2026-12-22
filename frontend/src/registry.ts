// Agent registry editor over meshrelay p=4 (structurally the files client, protocol verified
// against agents/meshcore.js 'protocol == 4' handler + win-registry-remote.js):
// plain JSON text commands, every reply echoes action+reqid; errors ride the same reply as {error}.
// NOTE: list values carry type as the STRING name ('REG_SZ', 'REG_DWORD', ...) — the agent
// upper-cases it (a numeric type throws in win-registry-remote setRegistryValue), so we send strings.

import { McClient } from './mcclient'

export interface RegValue { name: string; rawname?: string; type: string; value: string }
export interface RegList { subkeys: string[]; values: RegValue[]; error?: string }
export interface RegItem { hive: string; path: string; name: string; kind: 'key' | 'value' }

export function openRegistrySession(c: McClient, nodeid: string) {
  const tunnelid = 'reg' + Math.random().toString(36).substring(2, 14)
  let ws: WebSocket | null = null
  let paired = false
  let reqid = 0
  const waiters = new Map<number, (m: any) => void>()
  const timers: any[] = []
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  let pairResolve: (() => void) | null = null
  const pairPromise = new Promise<void>((res) => { pairResolve = res })

  c.send({ action: 'authcookie' })
  const offAuth = c.on('authcookie', (m) => {
    offAuth()
    ws = new WebSocket(`${proto}://${location.host}/meshrelay.ashx?browser=1&p=4&nodeid=${encodeURIComponent(nodeid)}&id=${tunnelid}&auth=${m.cookie}`)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => { c.send({ action: 'msg', type: 'tunnel', nodeid, usage: 1, value: `*/meshrelay.ashx?p=4&nodeid=${nodeid}&id=${tunnelid}&rauth=${m.rcookie}` }); }
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        if (!paired && (e.data === 'c' || e.data === 'cr')) { paired = true; ws!.send('4'); pairResolve?.(); return }
        if (e.data[0] === '{') { try { dispatchJson(e.data) } catch { } }
        return
      }
      const bin = new Uint8Array(e.data as ArrayBuffer)
      if (!paired && bin.length === 1 && bin[0] === 99) { paired = true; ws!.send('4'); pairResolve?.(); return }  // binary 'c' pair signal
      if (bin.length > 0 && bin[0] === 123) { try { dispatchJson(new TextDecoder().decode(bin)) } catch { } }        // binary-wrapped JSON reply
    }
  })

  function fire(id: number, m: any) { const w = waiters.get(id); if (w) { waiters.delete(id); w(m) } }
  function dispatchJson(text: string) {
    const m = JSON.parse(text)
    if (m.ctrlChannel === '102938') return
    if (m.reqid != null && waiters.has(m.reqid)) { fire(m.reqid, m); return }
    // Replies without an echoed reqid (shouldn't happen per agent code, be defensive):
    // a bare {error} goes to the oldest pending request.
    if (m.error !== undefined && waiters.size > 0) fire(waiters.keys().next().value as number, m)
  }

  const sendText = (o: any, ms = 25000): Promise<any> => {
    const id = ++reqid
    return new Promise((res, rej) => {
      waiters.set(id, (m: any) => { if (m.error !== undefined) rej(new Error(String(m.error))); else res(m) })
      timers.push(setTimeout(() => { waiters.delete(id); rej(new Error('timeout ' + o.action)) }, ms))
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ ...o, reqid: id }))
      else { waiters.delete(id); rej(new Error('tunnel not open')) }
    })
  }

  return {
    ready: () => Promise.race([
      pairPromise,
      new Promise<void>((_, rej) => { const t = setTimeout(() => rej(new Error('registry tunnel timeout')), 30000); timers.push(t) }),
    ]),
    // roots come back as a plain string array (win-registry-remote getRoots); accept objects too.
    async listroots(): Promise<string[]> {
      const m = await sendText({ action: 'listroots' })
      const arr: any[] = m.roots ?? []
      return arr.map((r: any) => typeof r === 'string' ? r : String(r.name ?? ''))
    },
    async list(hive: string, path: string): Promise<RegList> {
      const m = await sendText({ action: 'list', hive, path })
      return { subkeys: m.subkeys ?? [], values: m.values ?? [] }
    },
    async createkey(hive: string, path: string, name: string) { await sendText({ action: 'createkey', hive, path, name }) },
    async setvalue(hive: string, path: string, name: string, type: string, value: string) { await sendText({ action: 'setvalue', hive, path, name, type, value }) },
    async remove(items: RegItem[]) { await sendText({ action: 'delete', items }) },
    async rename(item: RegItem, newName: string) { await sendText({ action: 'rename', item, newName }) },
    close() { for (const t of timers) clearTimeout(t); waiters.clear(); try { ws?.close() } catch { } offAuth() },
  }
}
