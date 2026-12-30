// Agent remote desktop for the SPA: reuses MeshCentral's shipped viewer modules
// (agent-desktop canvas + agent-redir-ws tunnel adapter) instead of reimplementing
// the RLE/WebP frame protocol. API parity with views/default.handlebars connectMultiDesktop():
//   desk = CreateAgentRedirect(meshserver, CreateAgentRemoteDesktop(canvasId), host, authCookie, authRelayCookie, domainUrl)
//   desk.Start(nodeid) ; desk.Stop()
import type { McClient } from './mcclient'

declare global {
  interface Window { CreateAgentRedirect?: any; CreateAgentRemoteDesktop?: any; Q?: any }
}

// The viewer modules were written against the legacy console's helper globals.
// Provide the minimal modern equivalents so they run on the SPA page unchanged.
if (typeof window.Q === 'undefined') {
  window.Q = (x: any) => (typeof x === 'string' ? document.getElementById(x) : x)
}
// agent-redir-ws reads page-level urlargs (query-string bag) that only exists on legacy pages
;(window as any).urlargs ??= {}
// Legacy serialization util the viewer's unicode key path needs (public/commander-*.htm
// defines it inline on classic pages). Big-endian — byte order matters to the agent parser;
// without it every printable keystroke throws inside document.onkeypress (Enter/CapsLock
// survive because they ride a different serializer).
;(window as any).ShortToStr ??= (b: number) => String.fromCharCode((b >> 8) & 255, b & 255)

export async function openAgentDesktop(client: McClient, nodeid: string, canvasId: string): Promise<{ stop: () => void, m: any }> {
  if (!window.CreateAgentRedirect || !window.CreateAgentRemoteDesktop) {
    throw new Error('viewer modules not loaded (agent-desktop/agent-redir-ws script includes missing)')
  }
  const { cookie, rcookie } = await new Promise<{ cookie: string; rcookie: string }>((resolve, reject) => {
    const off = client.on('authcookie', (m: any) => { if (m.cookie) { off(); resolve({ cookie: m.cookie, rcookie: m.rcookie }) } })
    const t = setTimeout(() => { off(); reject(new Error('no authcookie')) }, 8000)
    client.send({ action: 'authcookie', nodeid })
    // keep the rcookie path warm the same way the terminal tunnel does
    void t
  })
  const canvas = new window.CreateAgentRemoteDesktop(canvasId)
  const desk = new window.CreateAgentRedirect({ send: (o: any) => client.send(o) }, canvas, location.host, cookie, rcookie, '/')
  desk.m.UseExtendedKeyFlag = true
  desk.Start(nodeid)
  // Input grab: mouse/touch handlers bind to the canvas, key handlers to window
  // (the module saves & later restores any pre-existing handlers — Stop() ungrabs).
  desk.m.GrabMouseInput()
  desk.m.GrabKeyInput()
  // Task 2 root cause: a static screen means ZERO payload on the redirection stream;
  // after ~3 min of silence the agent tears the CIRA channel down (channel-close from
  // agent side observed on the wire; browser then sees ws 1005, no close frame).
  // Keep the channel non-silent with the shipped ctrl-channel RTT probe every 10s
  // (same {ctrlChannel:102938,type:'rtt'} message agent-redir-ws itself speaks; the
  // agent answers it, so BOTH directions carry traffic). The module's own latency
  // prober self-disables at construction (latency.current === -1), so nothing kept
  // the wire alive on a frozen screen.
  const ka = setInterval(() => {
    try { desk.sendCtrlMsg(JSON.stringify({ ctrlChannel: 102938, type: 'rtt', time: Date.now() })) } catch { /* not open yet */ }
  }, 10000)
  return { stop: () => { clearInterval(ka); try { desk.Stop() } catch { /* already closed */ } }, m: desk.m }
}
