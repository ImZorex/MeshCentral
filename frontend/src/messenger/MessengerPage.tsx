// T-v — Messenger: modernized chat.
// Two surfaces, one store (see ./store.ts for the verified wire transport):
//  • Regular users: this single page (/messenger) — conversations list + active thread.
//  • Admins (siteadmin&2, same gate the server enforces for chat requests): additionally may
//    POP any conversation into its own FloatingWindow (cascade + drag, multi-window), per the
//    existing window conventions (T-j2 title rules, minimize dock works for free).
// Design notes (surprise-me leg): request lifecycle is visible in-list (outgoing = amber pulsing
// row, incoming = accept/decline card at top), unread dot on collapsed/pop-out entries, and the
// thread keeps everything in memory per session (server stores undelivered chat until the peer
// joins — pushStoredMessages — so no local persistence is needed; reload = fresh view, matching
// the server truth rather than a stale client cache).
import { useEffect, useRef, useState } from 'preact/hooks'
import { MessageCircle, Send, LogOut, ExternalLink, Inbox } from 'lucide-preact'
import { tl } from '../i18n'
import { messenger, useMessenger } from './store'
import { FloatingWindow } from '../FloatingWindow'
import type { Portal } from '../pages/Devices'

interface UserLite { id: string; username?: string; name?: string }

export function MessengerThread(p: { convId: string; compact?: boolean }) {
  const m = useMessenger()
  const c = m.convs[p.convId]
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }) }, [c?.msgs.length])
  if (c == null) return <div class="p-3 text-[12px] text-ink-dim">{tl('msg.gone', 'This conversation was closed.')}</div>
  const send = () => { if (text.trim()) { messenger.send(p.convId, text); setText('') } }
  return (
    <div class={'flex flex-col h-full ' + (p.compact ? '' : 'min-h-0')}>
      <div class="flex-1 overflow-auto p-3 grid gap-1.5 content-start">
        {c.msgs.map((x, i) => (
          <div key={i} class={'max-w-[80%] rounded-lg px-3 py-1.5 text-[13px] whitespace-pre-wrap break-words ' + (x.me ? 'self-center bg-accent/15 text-ink ml-auto' : 'bg-raised border border-line text-ink')}>
            {x.text}
            <div class="text-[10px] text-ink-dim mt-0.5">{new Date(x.t).toLocaleTimeString()}</div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div class="flex items-center gap-2 p-2 border-t border-line shrink-0">
        <span class={'w-2 h-2 rounded-full shrink-0 ' + (c.status === 'open' ? 'bg-ok' : 'bg-warn animate-pulse')} title={c.status} />
        <input class="flex-1 h-[var(--input-h)] px-3 rounded-md bg-raised border border-line text-[13px] outline-none focus:border-accent"
          placeholder={tl('msg.type', 'Type a message…')} value={text}
          onInput={(e: any) => setText(e.target.value)}
          onKeyDown={(e: any) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <button class="p-2 rounded-md hover:bg-hover text-accent-hi" title={tl('msg.send', 'Send')} onClick={send}><Send size={16} /></button>
        <button class="p-2 rounded-md hover:bg-hover text-ink-dim" title={tl('msg.leave', 'Close conversation')} onClick={() => messenger.close(p.convId)}><LogOut size={16} class="rotate-180" /></button>
      </div>
    </div>
  )
}

export function MessengerPage(p: { portal: Portal; users: UserLite[]; selfId?: string; isAdmin?: boolean }) {
  const m = useMessenger()
  const client = p.portal.client
  const [sel, setSel] = useState<string | null>(null)
  const [pops, setPops] = useState<string[]>([])
  const convs = m.snapshot().sort((a, b) => (b.msgs[b.msgs.length - 1]?.t ?? 0) - (a.msgs[a.msgs.length - 1]?.t ?? 0))
  const inc = m.pendingList()
  const selfId = p.selfId ?? ''
  const nameOf = (uid: string) => p.users.find(u => u.id === uid)?.name ?? uid.split('/').pop() ?? uid
  const target = convs.find(c => c.id === sel) ?? convs[0]

  function startWith(uid: string) {
    if (uid === selfId) return
    const tag = 'meshmessenger/' + encodeURIComponent(uid) + '/' + encodeURIComponent(selfId)
    messenger.request(uid, nameOf(uid), client, selfId)
    setSel(tag)
  }

  return (
    <div class="grid gap-[var(--gap)]">
      {inc.length > 0 && (
        <div class="rounded-card border border-accent/60 bg-raised p-3">
          <div class="flex items-center gap-2 text-[13px] font-medium mb-2"><Inbox size={15} class="text-accent-hi" />{tl('msg.requests', 'Chat requests')}</div>
          {inc.map(r => (
            <div key={r.tag} class="flex items-center gap-2 py-1">
              <span class="text-[13px] flex-1">{r.fromName} {tl('msg.wantsToChat', 'wants to start a chat')}</span>
              <button class="px-2.5 py-1 rounded-md border border-accent text-accent-hi text-[12px] hover:bg-hover" onClick={() => { messenger.accept(r.tag, selfId); setSel(r.tag) }}>{tl('msg.accept', 'Accept')}</button>
              <button class="px-2.5 py-1 rounded-md text-ink-dim text-[12px] hover:bg-hover" onClick={() => messenger.decline(r.tag)}>{tl('msg.decline', 'Decline')}</button>
            </div>
          ))}
        </div>
      )}

      <div class="rounded-card border border-line bg-surface overflow-hidden" style={{ height: 'min(560px, 64vh)' }}>
        <div class="flex h-full">
          <div class="w-56 shrink-0 border-r border-line overflow-auto p-2 grid gap-1 content-start">
            <div class="px-2 pt-1 pb-2 text-[11px] uppercase tracking-wide text-ink-dim">{tl('msg.conversations', 'Conversations')}</div>
            {convs.length === 0 && inc.length === 0 && <div class="px-2 text-[12px] text-ink-dim">{tl('msg.none', 'No conversations yet — start one from your team.')} {p.isAdmin ? '' : ''}</div>}
            {convs.map(c => (
              <button key={c.id} onClick={() => setSel(c.id)}
                class={'flex items-center gap-2 px-2 py-1.5 rounded-md text-[13px] text-left w-full hover:bg-hover ' + (target?.id === c.id ? 'bg-hover' : '')}>
                <MessageCircle size={14} class={c.status === 'open' ? 'text-ok' : 'text-warn'} />
                <span class="flex-1 truncate">{c.peerName}</span>
                {Object.keys(m.sent).includes(c.id) && c.msgs.length === 0 && <span class="w-1.5 h-1.5 rounded-full bg-warn animate-pulse" title={tl('msg.awaiting', 'Awaiting accept')} />}
              </button>
            ))}
            <div class="px-2 pt-3 pb-1 text-[11px] uppercase tracking-wide text-ink-dim">{tl('msg.team', 'Team')}</div>
            {p.users.filter(u => u.id !== selfId).slice(0, 50).map(u => (
              <button key={u.id} onClick={() => startWith(u.id)} class="flex items-center gap-2 px-2 py-1 rounded-md text-[12.5px] text-left w-full hover:bg-hover text-ink-dim">
                <Send size={12} /> <span class="truncate">{u.name}</span>
              </button>
            ))}
          </div>
          <div class="flex-1 min-w-0 flex flex-col">
            {target == null
              ? <div class="flex-1 flex items-center justify-center text-[13px] text-ink-dim">{tl('msg.pick', 'Select a conversation or start one from your team.')}</div>
              : <>
                <div class="px-3 py-2 border-b border-line flex items-center gap-2 shrink-0">
                  <span class="text-[13px] font-medium flex-1 truncate">{target.peerName}</span>
                  {p.isAdmin && !pops.includes(target.id) && (
                    <button class="p-1.5 rounded-md hover:bg-hover text-ink-dim" title={tl('msg.popout', 'Pop into its own window')}
                      onClick={() => setPops((v: string[]) => [...v, target.id])}><ExternalLink size={14} /></button>
                  )}
                </div>
                <MessengerThread convId={target.id} />
              </>}
          </div>
        </div>
      </div>

      {pops.filter(id => m.convs[id] != null).map(id => (
        <FloatingWindow key={id} devName={m.convs[id].peerName} tool="messenger" icon={MessageCircle} width="40vw" height="60vh"
          onClose={() => setPops((v: string[]) => v.filter(x => x !== id))}>
          <MessengerThread convId={id} compact />
        </FloatingWindow>
      ))}
    </div>
  )
}
