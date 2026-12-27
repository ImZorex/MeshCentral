// Agent file browser over meshrelay p=5 (protocol verified against default3 CreateRemoteFiles +
// p13gotFilesBinary framing: JSON text frames for commands, binary [1][len:3][payload] for file data).

import { McClient , hexId} from './mcclient'

export interface FileEntry { n: string; d: boolean; s?: number; t?: string }

export function openFileSession(c: McClient, nodeid: string) {
  const tunnelid = hexId()
  let ws: WebSocket | null = null
  let paired = false
  const waiters = new Map<string, (m: any) => void>()
  const binaryHandlers: ((d: Uint8Array) => void)[] = []
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'

  c.send({ action: 'authcookie' })
  const offAuth = c.on('authcookie', (m) => {
    offAuth()
    
    ws = new WebSocket(`${proto}://${location.host}/meshrelay.ashx?browser=1&p=5&nodeid=${encodeURIComponent(nodeid)}&id=${tunnelid}&auth=${m.cookie}`)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => { c.send({ action: 'msg', type: 'tunnel', nodeid, usage: 1, value: `*/meshrelay.ashx?p=5&nodeid=${nodeid}&id=${tunnelid}&rauth=${m.rcookie}` });  }
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        if (!paired && (e.data === 'c' || e.data === 'cr')) { paired = true; ws!.send('5'); fire('pair', {}); return }
        if (e.data[0] === '{') { try { dispatchJson(e.data) } catch { } }
        return
      }
      const bin = new Uint8Array(e.data as ArrayBuffer)
      if (!paired && bin.length === 1 && bin[0] === 99) { paired = true; ws!.send('5'); fire('pair', {}); return }  // binary 'c' pair signal
      if (bin.length > 0 && bin[0] === 123) { try { dispatchJson(new TextDecoder().decode(bin)) } catch { }; return }  // binary-wrapped JSON reply (agent sends all data binary)
      // Raw file-data chunk: [4B header][payload], byte3 bit0 = EOF
      for (const h of binaryHandlers) h(bin)
    }
  })
  const timers: any[] = []

  function fire(k: string, m: any) { const w = waiters.get(k); if (w) { waiters.delete(k); w(m) } }
  function dispatchJson(text: string) {
    const m = JSON.parse(text)
    if (m.ctrlChannel === '102938') return
    // agent replies carry no action field — dispatch on shape (verified on wire: ls -> {path,dir:[{n,t,d}]})
    if (m.dir !== undefined || m.path !== undefined) fire('lsdata', m)
    if (m.result !== undefined) fire('result', m)
    if (m.action === 'upload') fire(m.sub === 'ack' ? 'uploadack' : 'upload', m)
    fire(m.action || 'x', m)
  }
  function wait(k: string, ms = 25000): Promise<any> {
    return new Promise((res, rej) => {
      waiters.set(k, res)
      const t = setTimeout(() => { waiters.delete(k); rej(new Error('timeout ' + k)) }, ms)
      timers.push(t)
    })
  }
  const sendText = (o: any) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)) }

  return {
    ready: () => wait('pair'),
    async ls(path: string): Promise<{ files: FileEntry[] }> {
      sendText({ action: 'ls', reqid: Math.floor(Math.random() * 1e6), path })
      const r = await wait('lsdata')
      const dir = r.dir === null ? [] : (r.dir || [])
      return { files: dir.map((x: any) => ({ n: x.n, d: x.t === 2, s: x.s, t: x.d ? String(x.d).slice(0, 10) : undefined })) }
    },
    async mkdir(path: string) { sendText({ action: 'mkdir', reqid: Math.floor(Math.random() * 1e6), path }); return await wait('result').catch(() => null) },
    async rm(path: string, name: string) { sendText({ action: 'rm', reqid: Math.floor(Math.random() * 1e6), path, delfiles: [name], rec: false }); return await wait('result').catch(() => null) },
    async rename(path: string, oldname: string, name: string) { sendText({ action: 'rename', reqid: Math.floor(Math.random() * 1e6), path, oldname, name }); return await wait('result').catch(() => null) },
    async upload(dirPath: string, name: string, blob: Blob, onProgress?: (got: number, total: number) => void): Promise<boolean> {
      // agent-side protocol source: MeshAgent modules/meshcmd.js (kvmCtrlData + case 'upload')
      const reqid = Math.floor(Math.random() * 1e6)
      try {
        sendText({ action: 'upload', sub: 'start', reqid, path: dirPath, name })
        const st = await wait('upload', 15000)
        if (st.sub !== 'start') return false
        const CHUNK = 32768
        let off = 0
        while (off < blob.size) {
          const piece = new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer())
          const last = off + CHUNK >= blob.size
          const frame = new Uint8Array(4 + piece.length)
          const dv = new DataView(frame.buffer)
          dv.setUint32(0, last ? 0x01000001 : 0x01000000, false)
          frame.set(piece, 4)
          if (!ws || ws.readyState !== 1) return false
          // agent-side kvmCtrlData does Buffer.from(cmd,'base64'): chunks ride as BASE64 TEXT frames,
          // not binary (verified: modules/meshcmd.js) - binary frames would base64-decode to garbage.
          let bstr = ''
          for (let bi = 0; bi < frame.length; bi += 8192) bstr += String.fromCharCode.apply(null, frame.subarray(bi, bi + 8192))
          ws.send(btoa(bstr))
          await wait('uploadack', 20000)
          off += piece.length
          if (onProgress) onProgress(off, blob.size)
        }
        return true
      } catch { try { sendText({ action: 'upload', sub: 'cancel', reqid }) } catch { } return false }
    },
    async download(path: string, onProgress: (got: number, total: number) => void): Promise<Blob> {
      // meshctrl-proven framing: selector '5', id === remote path, chunks = [4B header][payload], byte3 bit0 = EOF
      const parts: Uint8Array[] = []
      let got = 0, total = 0, done = false
      const h = (bin: Uint8Array) => {
        if (done || bin.length <= 4) return
        parts.push(bin.subarray(4)); got += bin.length - 4
        if (onProgress) onProgress(got, total)
        if ((bin[3] & 1) !== 0) { done = true; res0 && res0() }
        else sendText({ action: 'download', sub: 'ack', id: path })
      }
      let res0: (() => void) | null = null
      binaryHandlers.push(h)
      sendText({ action: 'download', sub: 'start', id: path, path })
      const st = await wait('download', 30000)
      if (st.sub === 'start') { total = st.size || 0; sendText({ action: 'download', sub: 'startack', id: path }) }
      await new Promise<void>(res => { res0 = res; if (done) res(); else { const iv = setInterval(() => { if (done) { clearInterval(iv); res() } }, 80); timers.push(iv) } })
      binaryHandlers.splice(binaryHandlers.indexOf(h), 1)
      return new Blob(parts as any, { type: 'application/octet-stream' })
    },
    close() { for (const t of timers) { clearTimeout(t); clearInterval(t as any) } waiters.clear(); try { ws?.close() } catch { } offAuth() }
  }
}

export const fmtSize = (n?: number) => n == null ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n > 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B'
