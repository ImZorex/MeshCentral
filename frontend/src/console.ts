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
    const push = (v: any) => {
      if (typeof v !== 'string' || v.startsWith('Processing console command')) return
      parts.push(v)
      clearTimeout(silence)
      silence = setTimeout(() => { armed = false; off(); settle() }, quietMs)
    }
    // Two legitimate reply shapes: sessionid-routed console frames, and the runcommands
    // dispatch/error acks (meshuser.js stamps responseid on them). The 'OK' ack is not
    // output — pushing it pollutes parts and breaks JSON parsing in getServices/getProcesses
    // (meshctrl.js:2337 drops it the same way). Error results ARE surfaced: the console
    // reply never arrives in those cases, so without this the user sees nothing at all.
    const off = client.on('msg', (m: any) => { if (armed && m && (m.type === 'console' || m.type === 'ps')) push(m.value) })
    const off2 = client.on('runcommands', (m: any) => { if (armed && m && m.responseid === 'spa-console' && m.result && m.result !== 'OK') push(typeof m.result === 'string' ? m.result : JSON.stringify(m.result)) })
    const deadline = setTimeout(() => { off(); off2(); settle() }, 15000)
    client.send({ action: 'runcommands', nodeids: [nodeid], type: 4, cmds: cmd, reply: true, responseid: 'spa-console' })
  })
}

export type Proc = { pid: string; user?: string; cmd: string; mem?: number }
export type Svc = { name: string; display: string; running: boolean }

// Accepts either the JSON plist replies ({pid,name,cmd,user,mem}) or legacy text lines.
// Services over the WORKING channel (text console): 'listservices' replies with a JSON
// blob; start/stop ride console 'eval' (the JSON-type serviceStart/Stop replies die in
// routing because that path lacks sessionid stamping — verified against the lab agent).
export async function getServices(client: McClient, nodeid: string): Promise<Svc[]> {
  const chunks = await runConsole(client, nodeid, 'listservices', 3000)
  const txt = (chunks || []).join('')
  const v = (() => { try { return JSON.parse(txt) } catch { return null } })()
  if (!v) return []
  const list: Svc[] = []
  for (const [k, s] of Object.entries<any>(Array.isArray(v) ? Object.fromEntries(v.map((x: any, i: number) => [x.name ?? i, x])) : v))
    list.push({ name: s?.name ?? k, display: s?.displayName ?? s?.name ?? k, running: !!s?.running })
  return list.sort((a, b) => (b.running as any) - (a.running as any) || a.display.localeCompare(b.display))
}

export async function serviceToggle(client: McClient, nodeid: string, svc: Svc): Promise<boolean> {
  const js = 'try{var s=require(`service-manager`).manager.getService(`' + svc.name + '`);if(!s){`nosuch`}else{if(s.running){s.stop();`stopping`}else{s.start();`starting`}}}catch(e){`err`}'
  const chunks = await runConsole(client, nodeid, 'eval "' + js + '"', 2000)
  const out = (chunks || []).join('')
  return /starting|stopping/.test(out)
}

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
