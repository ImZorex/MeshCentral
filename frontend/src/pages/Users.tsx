import { useState } from 'preact/hooks'
import { UserCog, UserPlus, Trash2, ShieldCheck, KeyRound, UserX } from 'lucide-preact'
import type { Portal } from './Devices'

export interface McUser {
  id: string        // user//<name>
  name: string
  email: string
  siteadmin: number | null
  disabled: boolean
  groupIds: string[]
}

const FULL = 0xFFFFFFFF

export function UsersPage(props: { portal: Portal; users: McUser[]; groups: any[]; refresh: () => void }) {
  const { client } = props.portal
  const [add, setAdd] = useState<{ open: boolean; u: string; p: string; name: string; admin: boolean }>({ open: false, u: '', p: '', name: '', admin: false })
  const [confirmDel, setConfirmDel] = useState<McUser | null>(null)

  function create() {
    if (!client || !add.u.trim() || !add.p) return
    const off = client.on('adduser', (m: any) => {
      if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? 'User created' : 'Create failed: ' + (m.err ?? m.result ?? '')); props.refresh(); off() }
    })
    client.send({
      action: 'adduser', username: add.u.trim(), pass: add.p, name: add.name.trim() || add.u.trim(),
      siteadmin: add.admin ? FULL : 0, responseid: 'spa',
    })
    setTimeout(() => { off(); props.refresh() }, 6000)
    setAdd({ open: false, u: '', p: '', name: '', admin: false })
  }

  function resetMfa(u: McUser) {
    if (!client) return
    const off = client.on('edituser', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? '2FA cleared for ' + u.name : 'Reset failed'); props.refresh(); off() } })
    client.send({ action: 'edituser', userid: u.id, removeMultiFactor: true, responseid: 'spa' })
    setTimeout(() => off(), 8000)
  }

  function remove(u: McUser) {
    if (!client) return
    const off = client.on('deleteuser', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? 'User removed' : 'Delete failed'); props.refresh(); off() } })
    client.send({ action: 'deleteuser', userid: u.id, responseid: 'spa' })
    setTimeout(() => off(), 8000)
    setConfirmDel(null)
  }

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="flex justify-end">
        <button onClick={() => setAdd({ ...add, open: !add.open })} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><UserPlus size={14} /> New user</button>
      </div>

      {add.open && (
        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid grid-cols-2 md:grid-cols-5 gap-2 items-end max-w-3xl">
          <label class="grid gap-1 text-[12px] text-ink-dim">Username<input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.u} onInput={(e) => setAdd({ ...add, u: (e.target as HTMLInputElement).value })} /></label>
          <label class="grid gap-1 text-[12px] text-ink-dim">Display name<input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.name} onInput={(e) => setAdd({ ...add, name: (e.target as HTMLInputElement).value })} /></label>
          <label class="grid gap-1 text-[12px] text-ink-dim">Password<input type="password" class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.p} onInput={(e) => setAdd({ ...add, p: (e.target as HTMLInputElement).value })} /></label>
          <label class="flex items-center gap-2 text-[13px] pb-2"><input type="checkbox" checked={add.admin} onChange={(e) => setAdd({ ...add, admin: (e.target as HTMLInputElement).checked })} /> Site admin</label>
          <button onClick={create} class="h-[var(--input-h)] rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium">Create</button>
        </div>
      )}

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead><tr class="text-ink-dim text-left border-b border-line">
            <th class="px-3 font-medium h-[var(--row-h)]">User</th>
            <th class="px-3 font-medium">Email</th>
            <th class="px-3 font-medium w-28">Role</th>
            <th class="px-3 font-medium">Groups</th>
            <th class="px-3 font-medium w-32 text-right">Actions</th>
          </tr></thead>
          <tbody>
            {props.users.map(u => (
              <tr key={u.id} class={`h-[var(--row-h)] border-b border-line/50 last:border-0 hover:bg-hover ${u.disabled ? 'opacity-50' : ''}`}>
                <td class="px-3 font-medium flex items-center gap-2"><UserCog size={15} class="text-ink-dim" />{u.name}{u.disabled && <span class="text-[11px] text-bad border border-bad/40 rounded px-1">disabled</span>}</td>
                <td class="px-3 text-ink-dim">{u.email || '—'}</td>
                <td class="px-3">{u.siteadmin === FULL ? <span class="text-accent-hi flex items-center gap-1"><ShieldCheck size={13} /> admin</span> : <span class="text-ink-dim">standard</span>}</td>
                <td class="px-3 text-ink-dim truncate" title={u.groupIds.map(id => props.groups.find(g => g.id === id)?.name ?? id).join(', ')}>{u.groupIds.map(id => props.groups.find(g => g.id === id)?.name ?? id.split('/').pop()?.slice(0, 8)).join(', ') || '—'}</td>
                <td class="px-3">
                  <span class="flex justify-end gap-1 text-ink-dim">
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Reset 2FA" onClick={() => resetMfa(u)}><KeyRound size={14} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Remove user" onClick={() => setConfirmDel(u)}><Trash2 size={14} /></button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmDel && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setConfirmDel(null)}>
          <div class="rounded-card border border-line bg-surface p-5 max-w-sm grid gap-3" onClick={(e) => e.stopPropagation()}>
            <div class="font-semibold text-[14px] text-bad flex items-center gap-2"><UserX size={15} /> Remove user “{confirmDel.name}”?</div>
            <p class="text-[13px] text-ink-dim">All sessions and tokens for this account are revoked immediately.</p>
            <div class="flex justify-end gap-2">
              <button onClick={() => setConfirmDel(null)} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button onClick={() => remove(confirmDel)} class="h-[var(--input-h)] px-3 rounded-md bg-bad text-white text-[13px] font-medium">Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
