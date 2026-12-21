// Agent terminal tunnel (protocol verified against agent-redir-ws-0.1.1.js + apprelays.js pairing).
// Flow: generate tunnel id -> ask server (control socket) to make the agent dial the same relay id
// -> browser connects meshrelay.ashx?browser=1 -> raw bytes both ways, JSON ctrl frames on ctrlChannel 102938.

import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

export interface TerminalHandle { dispose: () => void }

export function openAgentTerminal(
  container: HTMLElement,
  opts: { nodeid: string; protocol: number; getAuthCookies: (cb: (cookie: string, rcookie: string) => void) => void },
  announce: (nodeid: string, rurl: string, protocol: number) => void,
  onStatus: (s: string) => void,
): TerminalHandle {
  const tunnelid = 'spa' + Math.random().toString(36).substring(2, 14)
  let disposed = false
  const status = (s: string) => onStatus(s)
  const term = new XTerm({ allowProposedApi: true, fontSize: 13, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', theme: { background: '#0b0f14' } })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.open(container)
  fit.fit()

  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  let ws: WebSocket
  const sendCtrl = (obj: any) => { if (ws && ws.readyState === 1) { obj.ctrlChannel = '102938'; ws.send(JSON.stringify(obj)) } }

  // Relay sockets are ticketed: authcookie gives {cookie} for the browser side, {rcookie} for the agent side
  opts.getAuthCookies((cookie: string, rcookie: string) => {
    if (disposed) return
    const url = `${proto}://${location.host}/meshrelay.ashx?browser=1&p=${opts.protocol}&nodeid=${encodeURIComponent(opts.nodeid)}&id=${tunnelid}&auth=${cookie}`
    ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      status('connected')
      sendCtrl({ type: 'rtt', time: Date.now() })
      announce(opts.nodeid, `*/meshrelay.ashx?p=${opts.protocol}&nodeid=${opts.nodeid}&id=${tunnelid}&rauth=${rcookie}`, opts.protocol)
      term.focus()
    }
    ws.onmessage = relayMessage
    ws.onclose = (e) => { if (!disposed) status('closed ' + e.code) }
    ws.onerror = () => status('error')
  })

  function relayMessage(e: MessageEvent) {
    if (!ws) return
    if (wsReceivedFirstData) { writeFrame(e); return }
    // First frame(s) may be the 'c' pairing signal from the server
    const s = typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer)
    if (s === 'c' || s === 'cr') {
      status('paired')
      // Channel selector: the agent needs the terminal type digit right after pairing (meshctrl sends 1=terminal / 6=powershell)
      const t = (typeof term !== 'undefined' && term) ? term : null
      sendCtrl({ type: 'termsize', cols: t ? t.cols : 80, rows: t ? t.rows : 24 })
      ws!.send('1')
      return
    }
    wsReceivedFirstData = true; writeFrame(e)
  }

  let wsReceivedFirstData = false
  function writeFrame(e: MessageEvent) {
    if (typeof e.data === 'string') {
      if (e.data[0] === '{') {
        try {
          const m = JSON.parse(e.data)
          if (m.ctrlChannel === '102938') {
            if (m.type === 'ping') sendCtrl({ type: 'pong' })
            else if (m.type === 'rtt') { /* roundtrip probe */ }
            return
          }
        } catch { /* fall through */ }
      }
      term.write(e.data as string)
      return
    }
    term.write(new Uint8Array(e.data as ArrayBuffer))
  }
  const dataDisp = term.onData((d: string) => { const sock = ws as WebSocket | undefined; if (sock && sock.readyState === 1) sock.send(new TextEncoder().encode(d)) })
  const resizeDisp = term.onResize(({ cols, rows }: { cols: number; rows: number }) => sendCtrl({ type: 'termsize', cols, rows }))
  const winResize = () => { try { fit.fit() } catch { } }
  window.addEventListener('resize', winResize)

  return {
    dispose: () => {
      disposed = true
      try { sendCtrl({ type: 'close' }) } catch { }
      window.removeEventListener('resize', winResize)
      dataDisp.dispose(); resizeDisp.dispose()
      try { ws?.close() } catch { }
      term.dispose()
    }
  }
}

// Agent protocol selection (default3: linux user shell=8, windows user shell=7, agent console=1)
export const protocolForDevice = (agentId: number): number => {
  const isWindows = agentId >= 1 && agentId <= 4
  return isWindows ? 7 : 8
}