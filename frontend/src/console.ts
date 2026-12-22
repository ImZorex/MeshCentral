// Agent console RPC: {action:'msg', type:'console', nodeid, value:<command>} runs agent
// console commands. Replies vary by command: generic console text comes back as
// {action:'msg', type:'console', value:<text>}; structured commands answer with their own
// type (e.g. 'ps' -> JSON process list). The server stamps sessionid so replies route
// back to the requesting socket (meshuser.js:3286).
import type { McClient } from './mcclient'

export function runConsole(client: McClient, nodeid: string, cmd: string, quietMs = 2500): Promise<any> {
  return new Promise((resolve) => {
    let parts: string[] = []
    let silence: any = 0
    let armed = true
    const settle = () => { clearTimeout(deadline); resolve(parts.length ? parts : null) }
    const off = client.on('msg', (m: any) => {
      if (!armed || !m || (m.type !== 'console' && m.type !== 'ps')) return
      // The server also echoes audit lines through this channel — not agent output:
      if (typeof m.value === 'string' && m.value.startsWith('Processing console command')) return
      parts.push(m.value)
      clearTimeout(silence)
      silence = setTimeout(() => { armed = false; off(); settle() }, quietMs)
    })
    const deadline = setTimeout(() => { off(); settle() }, 15000)
    client.send({ action: 'msg', type: 'console', nodeid, value: cmd })
  })
}

export type Proc = { pid: string; user?: string; cmd: string; mem?: number }

// Accepts either the JSON plist replies ({pid,name,cmd,user,mem}) or legacy text lines.
export function parsePs(chunks: any): Proc[] {
  const items: any[] = []
  for (const c of (Array.isArray(chunks) ? chunks : [chunks])) {
    if (c == null) continue
    const v = typeof c === 'string' ? (() => { try { return JSON.parse(c) } catch { return null } })() : c
    if (v && typeof v === 'object') {
      for (const p of Array.isArray(v) ? v : (v.list ?? [])) {
        items.push({ pid: String(p.pid ?? ''), user: p.user ?? p.name ?? '', cmd: p.cmd ?? p.name ?? '', mem: p.mem })
      }
    } else if (typeof c === 'string') {
      for (const l of c.split(/\r?\n/)) {
        const parts = l.split(', ')
        if (parts.length >= 2 && /^\d+/.test(parts[0])) {
          items.push(parts.length > 2 ? { pid: parts[0], user: parts[1], cmd: parts.slice(2).join(', ') } : { pid: parts[0], cmd: parts.slice(1).join(', ') })
        } else if (l.trim()) items.push({ pid: '', cmd: l })
      }
    }
  }
  return items
}
