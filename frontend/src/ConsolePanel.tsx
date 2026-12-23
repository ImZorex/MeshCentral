// Interactive agent console over the control socket 'msg'/'console' channel
// (legacy parity: default.handlebars:14522+ console pane + Disconnect/Restart buttons 14599-14602).
// Verbs: send {action:'msg', type:'console', nodeid, value:'<line>\n'}; replies arrive as
// {action:'msg', type:'console', nodeid, value, source?}. Agent-side commands: help, ps, runas,
// amt, netinfo, wakeonlan, meshinfo… (meshcore.js console switch).
import { useEffect, useRef, useState } from 'preact/hooks'
import { X } from 'lucide-preact'
import type { McClient } from './mcclient'

export function ConsolePanel(props: { client: McClient; nodeid: string; toast: (s: string) => void; onClose: () => void }) {
  const { client, nodeid } = props
  const [lines, setLines] = useState<string[]>(['Agent console — type a command (help for list).'])
  const [input, setInput] = useState('')
  const boxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const off = client.on('msg', (m: any) => {
      if (m.type === 'console' && m.nodeid === nodeid) {
        const v = typeof m.value === 'string' ? m.value : JSON.stringify(m.value ?? '')
        setLines(ls => [...ls.slice(-400), ...(v.startsWith('>') ? [v] : v.split('\n'))])
      }
    })
    // Passive open (legacy does not send anything; a bare newline trips the agent's parser)
    return off
  }, [nodeid])

  function send() {
    if (!input) return
    setLines(ls => [...ls, '> ' + input])
    client.send({ action: 'msg', type: 'console', nodeid, value: input + '\n' })
    setInput('')
  }
  function agentCtl(mode: number, label: string) {
    client.send({ action: 'agentdisconnect', nodeid, disconnectMode: mode })
    props.toast(label + ' requested')
  }
  useEffect(() => { if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight }, [lines])

  return (
    <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={props.onClose}>
      <div class="rounded-card border border-line bg-surface w-[46rem] h-[32rem] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div class="h-10 px-3 flex items-center gap-2 border-b border-line text-[13px] shrink-0">
          <span class="font-medium">Agent console</span>
          <button class="ml-auto h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={() => agentCtl(1, 'Agent disconnect')}>Disconnect agent</button>
          <button class="h-7 px-2 rounded-md border border-line hover:bg-hover text-[12px] text-bad" onClick={() => agentCtl(2, 'Agent restart')}>Restart agent</button>
          <button class="p-1 rounded hover:bg-hover" title="Close" onClick={props.onClose}><X size={15} /></button>
        </div>
        <div ref={boxRef} class="flex-1 min-h-0 overflow-auto p-3 font-mono text-[12px] leading-5 whitespace-pre-wrap">
          {lines.map((l, i) => <div key={i} class={l.startsWith('>') ? 'text-accent-hi' : ''}>{l}</div>)}
        </div>
        <div class="p-2 border-t border-line flex gap-2 shrink-0">
          <input class="flex-1 h-8 px-2 rounded-md bg-raised border border-line text-[12px] font-mono focus:outline-none focus:border-accent"
            value={input} placeholder="command…" autofocus
            onInput={(e) => setInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => { if ((e as any).key === 'Enter') send() }} />
          <button onClick={send} class="h-8 px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium">Run</button>
        </div>
      </div>
    </div>
  )
}
