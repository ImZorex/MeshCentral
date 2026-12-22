// Registry editor overlay — left tree (roots -> lazy subkeys, hive+path breadcrumb),
// right values table (double-click inline edit -> setvalue). Wire via registry.ts (p=4 tunnel).

import { useEffect, useRef, useState } from 'preact/hooks'
import { Network, ChevronRight, ChevronDown, FolderOpen, X, RefreshCw } from 'lucide-preact'
import type { McClient } from './mcclient'
import { openRegistrySession, type RegValue, type RegItem } from './registry'

interface Sel { hive: string; path: string }

export function RegistryPanel(props: { client: McClient; dev: { id: string; name: string; agentId?: number; os?: string }; toast: (s: string) => void; onClose: () => void }) {
  const { client, dev, toast, onClose } = props
  const sess = useRef<any>(null)
  const [roots, setRoots] = useState<string[] | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [kids, setKids] = useState<Record<string, string[]>>({})
  const [sel, setSel] = useState<Sel | null>(null)
  const [values, setValues] = useState<RegValue[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ name: string; type: string; value: string } | null>(null)
  const [newKey, setNewKey] = useState('')
  const [renaming, setRenaming] = useState<RegItem | null>(null)
  const [renameTo, setRenameTo] = useState('')
  const [confirmDel, setConfirmDel] = useState<RegItem | null>(null)

  const k = (hive: string, path: string) => hive + '|' + path
  const segOf = (path: string) => path.split('\\').filter(Boolean)
  const parentOf = (path: string) => segOf(path).slice(0, -1).join('\\')
  const lastOf = (path: string) => { const s = segOf(path); return s[s.length - 1] ?? '' }
  const joinP = (path: string, name: string) => (path ? path + '\\' + name : name)

  useEffect(() => {
    const s = openRegistrySession(client, dev.id)
    sess.current = s
    s.ready().then(async () => setRoots(await s.listroots())).catch((e: any) => { toast('Registry session failed: ' + (e?.message ?? e)); onClose() })
    return () => { s.close(); sess.current = null }
  }, [dev.id])

  async function selectKey(hive: string, path: string) {
    if (!sess.current) return
    setBusy('listing'); setEdit(null)
    try {
      const r = await sess.current.list(hive, path)
      setSel({ hive, path }); setValues(r.values)
      setKids(m => ({ ...m, [k(hive, path)]: r.subkeys }))
    } catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
    setBusy(null)
  }

  async function toggle(hive: string, path: string) {
    const key = k(hive, path)
    if (open[key]) { setOpen(o => ({ ...o, [key]: false })); return }
    setOpen(o => ({ ...o, [key]: true }))
    if (!kids[key] && sess.current) {
      setBusy('listing')
      try { const r = await sess.current.list(hive, path); setKids(m => ({ ...m, [key]: r.subkeys })) }
      catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
      setBusy(null)
    }
  }

  async function addKey() {
    if (!sel || !newKey.trim() || !sess.current) return
    try {
      await sess.current.createkey(sel.hive, sel.path, newKey.trim())
      toast('Key created')
      const childKey = k(sel.hive, joinP(sel.path, newKey.trim()))
      setKids(m => ({ ...m, [k(sel.hive, sel.path)]: [...(m[k(sel.hive, sel.path)] ?? []), newKey.trim()] }))
      setOpen(o => ({ ...o, [childKey]: false }))
      setNewKey('')
    } catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
  }

  async function saveEdit(value: string) {
    if (!sel || !edit || !sess.current) return
    setEdit(null) // settle first — Enter also fires the input's blur; guard the double-save
    if (/^(REG_DWORD|REG_QWORD)$/i.test(edit.type) && !/^(0x[0-9a-fA-F]+|\d+)$/.test(value.trim())) { toast('Numeric (decimal or 0x…) expected for ' + edit.type); return }
    try {
      await sess.current.setvalue(sel.hive, sel.path, edit.name, edit.type, value)
      toast('Value saved')
      await selectKey(sel.hive, sel.path)
    } catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
    setEdit(null)
  }

  async function doDelete(item: RegItem) {
    if (!sess.current) return
    try {
      await sess.current.remove([item])
      toast('Deleted')
      setConfirmDel(null)
      const pk = k(item.hive, item.path)
      setKids(m => ({ ...m, [pk]: (m[pk] ?? []).filter(x => x !== item.name) }))
      if (sel && sel.hive === item.hive && sel.path === item.path) selectKey(item.hive, item.path)
    } catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
  }

  async function doRename() {
    if (!renaming || !renameTo.trim() || !sess.current) return
    const item = renaming
    try {
      await sess.current.rename(item, renameTo.trim())
      toast('Renamed')
      setRenaming(null); setRenameTo('')
      const pk = k(item.hive, item.path)
      setKids(m => ({ ...m, [pk]: (m[pk] ?? []).map(x => x === item.name ? renameTo.trim() : x) }))
      if (sel && sel.hive === item.hive && sel.path === item.path) selectKey(item.hive, item.path)
    } catch (e: any) { toast('Registry: ' + (e?.message ?? e)) }
  }

  function renderNode(hive: string, path: string, depth: number) {
    const key = k(hive, path)
    const label = segOf(path).slice(-1)[0] ?? hive
    const isOpen = !!open[key]
    return (
      <div key={key}>
        <div class={`flex items-center gap-1 pr-1 rounded cursor-pointer text-[12px] ${sel && sel.hive === hive && sel.path === path ? 'bg-hover' : 'hover:bg-hover'}`}
          style={{ paddingLeft: depth * 12 + 4 }}
          onClick={() => { selectKey(hive, path) }}>
          <span class="w-4 shrink-0 flex items-center justify-center cursor-pointer"
            onClick={(ev: any) => { ev.stopPropagation(); toggle(hive, path) }}>
            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </span>
          <FolderOpen size={12} class="text-accent-hi shrink-0" />
          <span class="truncate py-0.5" title={hive + (path ? '\\' + path : '')}>{label}</span>
          {depth > 0 && (
            <span class="ml-auto shrink-0 flex gap-1 opacity-0 hover:opacity-100 group-hover/tree:opacity-100">
              <button class="text-ink-dim hover:text-ink text-[11px]" title="Rename key" onClick={(ev: any) => { ev.stopPropagation(); setRenaming({ hive, path: parentOf(path), name: lastOf(path), kind: 'key' }) }}>Aa</button>
              <button class="text-bad text-[11px]" title="Delete key" onClick={(ev: any) => { ev.stopPropagation(); setConfirmDel({ hive, path: parentOf(path), name: lastOf(path), kind: 'key' }) }}>x</button>
            </span>
          )}
        </div>
        {isOpen && (kids[key] ?? []).map(sub => renderNode(hive, joinP(path, sub), depth + 1))}
      </div>
    )
  }

  const isWin = dev.agentId === 1 || /windows/i.test(dev.os ?? '')
  return (
    <div class="fixed inset-3 z-30 rounded-card border border-line bg-surface overflow-hidden flex flex-col">
      <div class="h-10 px-3 flex items-center gap-1 border-b border-line bg-raised text-[13px] shrink-0">
        <Network size={14} class="text-accent-hi mr-1" /><span class="font-medium mr-2">{dev.name}</span>
        {sel && (
          <span class="flex items-center gap-0.5 text-[12px] min-w-0 overflow-hidden">
            <button class="px-1 rounded hover:bg-hover text-ink-soft shrink-0" onClick={() => selectKey(sel.hive, '')}>{sel.hive}</button>
            {segOf(sel.path).map((s, i, a) => (
              <span class="flex items-center shrink-0"><span class="text-ink-dim">\</span>
                <button class="px-1 rounded hover:bg-hover text-ink-soft" onClick={() => selectKey(sel.hive, a.slice(0, i + 1).join('\\'))}>{s}</button></span>
            ))}
          </span>
        )}
        {busy && <span class="ml-3 text-accent-hi text-[12px] shrink-0">{busy}</span>}
        <button class="ml-auto p-1 rounded hover:bg-hover shrink-0" title="Refresh" onClick={() => sel && selectKey(sel.hive, sel.path)}><RefreshCw size={14} /></button>
        <button class="p-1 rounded hover:bg-hover shrink-0" onClick={onClose}><X size={15} /></button>
      </div>
      {!isWin && <div class="px-3 py-1 text-[11px] text-warn border-b border-line bg-raised">Registry is only supported on Windows agents — the agent will reject other platforms.</div>}
      <div class="flex-1 min-h-0 flex">
        <div class="w-80 shrink-0 overflow-auto border-r border-line py-1 group/tree">
          {!roots && <div class="p-3 text-ink-dim text-[12px]">Opening registry session…</div>}
          {(roots ?? []).map(r => renderNode(r, '', 0))}
        </div>
        <div class="flex-1 overflow-auto">
          {!sel && <div class="p-4 text-ink-dim text-[13px]">Select a key in the tree.</div>}
          {sel && (
            <div class="grid">
              <div class="flex items-center gap-2 px-3 py-2 border-b border-line text-[12px] sticky top-0 bg-surface">
                <input value={newKey} onInput={(e) => setNewKey((e.target as HTMLInputElement).value)} placeholder="New key name"
                  onKeyDown={(e: any) => { if (e.key === 'Enter') addKey() }}
                  class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] w-48 focus:outline-none focus:border-accent" />
                <button disabled={!newKey.trim()} onClick={addKey}
                  class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium">New Key</button>
                <span class="text-ink-dim ml-auto">{(values ?? []).length} value(s)</span>
              </div>
              <table class="w-full text-[12px]">
                <thead>
                  <tr class="text-ink-dim text-left border-b border-line">
                    <th class="px-3 py-1.5 font-medium">Name</th><th class="px-3 py-1.5 font-medium w-36">Type</th>
                    <th class="px-3 py-1.5 font-medium">Data</th><th class="px-3 py-1.5 w-24"></th>
                  </tr>
                </thead>
                <tbody>
                  {(values ?? []).map((v, i) => (
                    <tr key={i} class="border-b border-line/50 last:border-0 hover:bg-hover group/val">
                      <td class="px-3 py-1.5 truncate max-w-[16rem]" title={v.rawname ?? v.name}>{v.name}</td>
                      <td class="px-3 py-1.5 text-ink-dim font-mono text-[11px]">{v.type}</td>
                      <td class="px-3 py-1.5 font-mono text-[11px] cursor-text"
                        onDblClick={() => setEdit({ name: v.rawname ?? (v.name === '(Default)' ? '' : v.name), type: v.type || 'REG_SZ', value: String(v.value ?? '') })}>
                        {edit && edit.name === (v.rawname ?? '') ? (
                          <input autoFocus value={edit.value}
                            onInput={(e) => setEdit(x => x ? { ...x, value: (e.target as HTMLInputElement).value } : x)}
                            onKeyDown={(e: any) => { if (e.key === 'Enter') saveEdit(edit.value); if (e.key === 'Escape') setEdit(null) }}
                            onBlur={() => saveEdit(edit.value)}
                            class="h-6 w-full px-1.5 rounded bg-raised border border-accent text-[11px] font-mono focus:outline-none" />
                        ) : <span class="block truncate max-w-[28rem]" title={String(v.value ?? '')}>{String(v.value ?? '')}</span>}
                      </td>
                      <td class="px-3 py-1.5 text-right whitespace-nowrap">
                        {!confirmDel && (
                          <button class="opacity-0 group-hover/val:opacity-100 text-ink-soft hover:text-ink mr-2" title="Rename value"
                            onClick={() => setRenaming({ hive: sel.hive, path: sel.path, name: v.rawname ?? (v.name === '(Default)' ? '' : v.name), kind: 'value' })}>Aa</button>
                        )}
                        <button class="text-bad hover:opacity-80" title="Delete value"
                          onClick={() => setConfirmDel({ hive: sel.hive, path: sel.path, name: v.rawname ?? (v.name === '(Default)' ? '' : v.name), kind: 'value' })}>Del</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {values && values.length === 0 && <div class="p-4 text-ink-dim">This key has no values.</div>}
            </div>
          )}
        </div>
      </div>
      {renaming && (
        <div class="absolute inset-x-0 bottom-0 border-t border-line bg-raised px-3 py-2 flex items-center gap-2 text-[12px]">
          <span class="text-ink-dim">Rename {renaming.kind} “{renaming.name || '(Default)'}” to</span>
          <input autoFocus value={renameTo} onInput={(e) => setRenameTo((e.target as HTMLInputElement).value)}
            onKeyDown={(e: any) => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenaming(null) }}
            class="h-7 px-2 rounded-md bg-surface border border-line text-[12px] w-64 focus:outline-none focus:border-accent" />
          <button onClick={doRename} class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi text-white text-[12px] font-medium">OK</button>
          <button onClick={() => setRenaming(null)} class="h-7 px-2.5 rounded-md border border-line hover:bg-hover text-[12px]">Cancel</button>
        </div>
      )}
      {confirmDel && (
        <div class="absolute inset-x-0 bottom-0 border-t border-line bg-raised px-3 py-2 flex items-center gap-2 text-[12px]">
          <span class="text-bad font-medium">Delete {confirmDel.kind} “{confirmDel.name || '(Default)'}”{confirmDel.kind === 'key' ? ' and all subkeys' : ''}?</span>
          <span class="text-ink-dim truncate">{confirmDel.hive}\{confirmDel.kind === 'key' ? joinP(confirmDel.path, confirmDel.name) : confirmDel.path}</span>
          <button onClick={() => doDelete(confirmDel)} class="ml-auto h-7 px-2.5 rounded-md bg-bad hover:opacity-90 text-white text-[12px] font-medium">Delete</button>
          <button onClick={() => setConfirmDel(null)} class="h-7 px-2.5 rounded-md border border-line hover:bg-hover text-[12px]">Cancel</button>
        </div>
      )}
    </div>
  )
}
