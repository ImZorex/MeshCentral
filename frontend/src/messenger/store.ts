// T-v: Messenger conversation store.
// Transport (line-verified in recon notes): chat is a DEDICATED relay socket —
//   /meshrelay.ashx?id=meshmessenger%2F<uidA>%2F<uidB>   (meshrelay.js:169, p forced 200 at :196,
//   pairing + membership at :360-375). Frames: {action:'chat',msg:'text'} both ways (the bridge is a
//   dumb pipe between exactly the two named users, so 'from' is implied: anything received is peer),
//   images as {ctrlChannel:'102938',type:'image',image}. Chat REQUESTS ride the MAIN socket:
//   {action:'meshmessenger',userid} -> server delivers {action:'msg',type:'notify',tag:'meshmessenger/..'}
//   to the target (meshuser.js:2302-2325); accepting = dialing that tag.
import { useEffect, useState } from 'preact/hooks'

export interface Msg { me: boolean; text: string; t: number }
export interface Conv {
  id: string            // bridge id, 'meshmessenger/<uidA>/<uidB>' (encoded ids)
  peer: string          // peer userid
  peerName: string
  msgs: Msg[]
  status: 'idle' | 'connecting' | 'open' | 'closed'
}

type Listener = () => void

class MessengerStore {
  convs: Record<string, Conv> = {}
  pending: { tag: string; from: string; fromName: string }[] = []   // inbound requests not yet answered
  sent: Record<string, boolean> = {}                                // outbound requests awaiting accept
  private sock: Record<string, WebSocket | null> = {}
  private ls = new Set<Listener>()

  subscribe(f: Listener) { this.ls.add(f); return () => { this.ls.delete(f) } }
  private bump() { this.ls.forEach(f => f()) }
  snapshot(): Conv[] { return Object.values(this.convs) }
  pendingList() { return this.pending.slice() }
  sentList() { return Object.keys(this.sent) }

  private static peerOf(id: string, self: string): string {
    // tag shape: 'meshmessenger/' + encodeURIComponent(uidA) + '/' + encodeURIComponent(uidB)
    const parts = id.slice('meshmessenger/'.length).split('/')
    const a = decodeURIComponent(parts[0]), b = decodeURIComponent(parts[1])
    return a === self ? b : a
  }

  // Main-socket notify hook: returns true when this store consumed the frame (App skips the toast).
  interceptNotify(m: any, self: string): boolean {
    const tag = typeof m.tag === 'string' ? m.tag : ''
    if (m.type !== 'notify' || !tag.startsWith('meshmessenger/') || typeof m.userid !== 'string') return false
    if (m.userid === self) {           // someone asked US to chat
      if (!this.pending.some(p => p.tag === tag)) {
        this.pending.push({ tag, from: m.userid, fromName: String(m.username || m.title || m.userid.split('/').pop()) })
        this.bump()
      }
      return true
    }
    return false                       // a notify about our own outbound request — leave to toast
  }

  accept(tag: string, self: string) {
    this.pending = this.pending.filter(p => p.tag !== tag)
    this.open(tag, MessengerStore.peerOf(tag, self))
    this.bump()
  }
  decline(tag: string) { this.pending = this.pending.filter(p => p.tag !== tag); this.bump() }

  request(peerUserId: string, peerName: string, client: any, self: string) {
    const tag = 'meshmessenger/' + encodeURIComponent(peerUserId) + '/' + encodeURIComponent(self)
    client.send({ action: 'meshmessenger', userid: peerUserId })
    this.sent[tag] = true
    this.open(tag, peerUserId, peerName)   // dial the bridge; messages queue until peer joins
    this.bump()
  }

  open(id: string, peer: string, peerName?: string) {
    if (this.convs[id]) { if (this.convs[id].status !== 'open') this.dial(id); return }
    this.convs[id] = { id, peer, peerName: peerName ?? peer.split('/').pop() ?? peer, msgs: [], status: 'connecting' }
    this.dial(id)
    this.bump()
  }

  private dial(id: string) {
    const c = this.convs[id]; c.status = 'connecting'
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://'
    // NB: no re-encode — the bridge id already carries %2F-encoded userids (server URL-decodes once)
    const ws = new WebSocket(proto + location.host + '/meshrelay.ashx?id=' + id)
    this.sock[id] = ws
    ws.onopen = () => { c.status = 'open'; this.bump() }
    ws.onmessage = (ev: any) => {
      let x: any = null; try { x = JSON.parse(String(ev.data)) } catch { return }
      if (x && x.action === 'chat' && typeof x.msg === 'string') { c.msgs.push({ me: false, text: x.msg, t: Date.now() }); this.bump() }
    }
    ws.onclose = () => { if (this.sock[id] === ws) this.sock[id] = null; c.status = 'closed'; this.bump() }
    ws.onerror = () => { }
  }

  send(id: string, text: string) {
    const c = this.convs[id]; if (!c || !text.trim()) return
    const ws = this.sock[id]
    if (ws != null && ws.readyState === 1) { try { ws.send(JSON.stringify({ action: 'chat', msg: text })) } catch { } }
    c.msgs.push({ me: true, text, t: Date.now() }); this.bump()
  }

  // peer-initiated bridge join arrives with no prior state: expose via a conv on first frame is not
  // possible from a closed pipe, so accept() covers the request flow; direct joins reuse open().
  close(id: string) {
    try { this.sock[id] && this.sock[id].close() } catch { }
    this.sock[id] = null; delete this.convs[id]; delete this.sent[id]; this.bump()
  }
}

export const messenger = new MessengerStore()

export function useMessenger() {
  const [, setTick] = useState(0)
  useEffect(() => messenger.subscribe(() => setTick(x => x + 1)), [])
  return messenger
}
