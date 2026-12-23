import { useState } from 'preact/hooks'
import { UserCog, UserPlus, Trash2, ShieldCheck, KeyRound, UserX, Eye, MousePointerClick, MessageSquare } from 'lucide-preact'
import type { Portal } from './Devices'
import { useSort, SortHeader } from '../sort'
import { ROLES, ROLE_ORDER, deriveRole, type RoleId } from '../roles'

export interface McUser {
  id: string        // user//<name>
  name: string
  email: string
  siteadmin: number | null
  disabled: boolean
  groupIds: string[]
}

// Union of a user's device rights across all group links (mesh docs hold the links).
function rightsOf(u: McUser, groups: any[]): number {
  let r = 0
  for (const g of groups) { const l = g.links?.[u.id]; if (l?.rights != null) r |= (l.rights >>> 0) }
  return r >>> 0
}

const ROLE_ICON: Record<string, any> = { admin: ShieldCheck, operator: MousePointerClick, viewer: Eye, custom: UserCog }

export function UsersPage(props: { portal: Portal; users: McUser[]; groups: any[]; refresh: () => void }) {
  const { client } = props.portal
  const su = useSort(props.users, { name: (u: McUser) => u.name, email: (u: McUser) => u.email || '' }, 'name')
  const [add, setAdd] = useState<{ open: boolean; u: string; p: string; name: string; role: RoleId; groups: Record<string, boolean> }>(
    { open: false, u: '', p: '', name: '', role: 'viewer', groups: {} })

  function create() {
    if (!client || !add.u.trim() || !add.p) return
    const preset = ROLES[add.role]
    const meshids = Object.keys(add.groups).filter(k => add.groups[k])
    const off = client.on('adduser', (m: any) => {
      if (m.responseid !== 'spa') return
      if (m.result !== 'ok') { props.portal.toast('Create failed: ' + (m.err ?? m.result ?? '')); off(); props.refresh(); return }
      // Chain group memberships with the role's device rights
      let done = 0
      if (meshids.length === 0) { props.portal.toast(`User created (${preset.label})`); off(); props.refresh(); return }
      const offm = client.on('addmeshuser', (x: any) => {
        if (x.responseid !== 'spa-groups') return
        if (++done >= meshids.length) { props.portal.toast(`User created (${preset.label})`); off(); offm(); props.refresh() }
      })
      for (const meshid of meshids) {
        client.send({ action: 'addmeshuser', meshid, userid: 'user//' + add.u.trim(), meshadmin: preset.rights, responseid: 'spa-groups' })
      }
      setTimeout(() => { offm(); off(); props.refresh() }, 8000)
    })
    client.send({
      action: 'adduser', username: add.u.trim(), pass: add.p, name: add.name.trim() || add.u.trim(),
      siteadmin: preset.siteadmin, responseid: 'spa',
    })
    setTimeout(() => off(), 10000)
    setAdd({ open: false, u: '', p: '', name: '', role: 'viewer', groups: {} })
  }

  // Apply a role to an existing user: siteadmin via edituser + rights on every group they touch.
  function setRole(u: McUser, role: RoleId) {
    if (!client) return
    const preset = ROLES[role]
    const off = client.on('edituser', (m: any) => {
      if (m.responseid !== 'spa') return
      let n = 0
      const ids = u.groupIds.length ? u.groupIds : []
      if (ids.length === 0) { props.portal.toast(m.result === 'ok' ? `Role set (${preset.label})` : 'Role change failed: ' + (m.err ?? m.result ?? 'error')); off(); props.refresh(); return }
      const offm = client.on('addmeshuser', (x: any) => {
        if (x.responseid !== 'spa-groups') return
        if (++n >= ids.length) { props.portal.toast(`Role set (${preset.label})`); off(); offm(); props.refresh() }
      })
      for (const meshid of ids) client.send({ action: 'addmeshuser', meshid, userid: u.id, meshadmin: preset.rights, responseid: 'spa-groups' })
      setTimeout(() => { offm(); off(); props.refresh() }, 8000)
    })
    client.send({ action: 'edituser', userid: u.id, siteadmin: preset.siteadmin, responseid: 'spa' })
    setTimeout(() => off(), 10000)
  }

  function resetMfa(u: McUser) {
    if (!client) return
    const off = client.on('edituser', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? '2FA cleared for ' + u.name : 'Reset failed'); props.refresh(); off() } })
    client.send({ action: 'edituser', userid: u.id, removeMultiFactor: true, responseid: 'spa' })
    setTimeout(() => off(), 8000)
  }

  function remove(u: McUser) {
    if (!client) return
    const off = client.on('deleteuser', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? 'User removed' : 'Delete failed: ' + (m.result === 'ok' ? '' : String(m.result ?? '').replace(/^Error: */,''))); props.refresh(); off() } })
    client.send({ action: 'deleteuser', userid: u.id, responseid: 'spa' })
    setTimeout(() => off(), 8000)
    setConfirmDel(null)
  }
  const [confirmDel, setConfirmDel] = useState<McUser | null>(null)

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="flex justify-end">
        <button onClick={() => setAdd({ ...add, open: !add.open })} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><UserPlus size={14} /> New user</button>
      </div>

      {add.open && (
        <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] grid grid-cols-2 md:grid-cols-4 gap-3 items-end max-w-3xl">
          <label class="grid gap-1 text-[12px] text-ink-dim">Username<input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.u} onInput={(e) => setAdd({ ...add, u: (e.target as HTMLInputElement).value })} /></label>
          <label class="grid gap-1 text-[12px] text-ink-dim">Display name<input class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.name} onInput={(e) => setAdd({ ...add, name: (e.target as HTMLInputElement).value })} /></label>
          <label class="grid gap-1 text-[12px] text-ink-dim">Password<input type="password" class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.p} onInput={(e) => setAdd({ ...add, p: (e.target as HTMLInputElement).value })} /></label>
          <label class="grid gap-1 text-[12px] text-ink-dim">Role
            <select class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink" value={add.role}
              onChange={(e) => setAdd({ ...add, role: (e.target as HTMLSelectElement).value as RoleId })}>
              {ROLE_ORDER.map(r => <option value={r}>{ROLES[r].label} — {ROLES[r].blurb}</option>)}
            </select>
          </label>
          <div class="col-span-2 md:col-span-4 grid gap-1">
            <span class="text-[12px] text-ink-dim">Device groups</span>
            <div class="flex flex-wrap gap-3">
              {props.groups.map((g: any) => (
                <label class="flex items-center gap-1.5 text-[13px]">
                  <input type="checkbox" checked={!!add.groups[g.id]} onChange={(e) => setAdd({ ...add, groups: { ...add.groups, [g.id]: (e.target as HTMLInputElement).checked } })} />
                  {g.name}
                </label>
              ))}
            </div>
          </div>
          <button onClick={create} class="md:col-span-4 h-[var(--input-h)] rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium">Create</button>
        </div>
      )}

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead><tr class="text-ink-dim text-left border-b border-line">
            <SortHeader u={su} col="name" label="User" cls="h-[var(--row-h)]" />
            <SortHeader u={su} col="email" label="Email" />
            <th class="px-3 font-medium w-36 h-[var(--row-h)]">Role</th>
            <th class="px-3 font-medium h-[var(--row-h)]">Groups</th>
            <th class="px-3 font-medium w-32 text-right h-[var(--row-h)]">Actions</th>
          </tr></thead>
          <tbody>
            {su.sorted.map(u => {
              const role = deriveRole(u.siteadmin, rightsOf(u, props.groups))
              const Icon = ROLE_ICON[role] ?? UserCog
              return (
              <tr key={u.id} class={`h-[var(--row-h)] border-b border-line/50 last:border-0 hover:bg-hover ${u.disabled ? 'opacity-50' : ''}`}>
                <td class="px-3 font-medium"><span class="flex items-center gap-2"><UserCog size={15} class="text-ink-dim" />{u.name}{u.disabled && <span class="text-[11px] text-bad border border-bad/40 rounded px-1">disabled</span>}</span></td>
                <td class="px-3 text-ink-dim">{u.email || '—'}</td>
                <td class="px-3">
                  <span class="flex items-center gap-1.5">
                    <Icon size={13} class={role === 'admin' ? 'text-accent-hi' : 'text-ink-dim'} />
                    <select class="h-7 px-1.5 rounded-md bg-raised border border-line text-[12px] text-ink max-w-[120px]" value={role === 'custom' ? '' : role} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) setRole(u, v as RoleId) }}>
                      <option value="" disabled>custom…</option>
                      {ROLE_ORDER.map(r => <option value={r}>{ROLES[r].label}</option>)}
                    </select>
                  </span>
                </td>
                <td class="px-3 text-ink-dim truncate" title={u.groupIds.map(id => props.groups.find(g => g.id === id)?.name ?? id).join(', ')}>{u.groupIds.map(id => props.groups.find(g => g.id === id)?.name ?? id.split('/').pop()?.slice(0, 8)).join(', ') || '—'}</td>
                <td class="px-3">
                  <span class="flex justify-end gap-1 text-ink-dim">
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Chat" onClick={() => { if (!client) return; client.send({ action: 'meshmessenger', userid: u.id }); window.open('/messenger?id=meshmessenger/' + (props.portal.selfId || '') + '/' + u.id + '&title=' + encodeURIComponent(u.name), 'messenger:' + u.id, 'width=560,height=620') }}><MessageSquare size={15} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Reset 2FA" onClick={() => resetMfa(u)}><KeyRound size={14} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Remove user" onClick={() => setConfirmDel(u)}><Trash2 size={14} /></button>
                  </span>
                </td>
              </tr>
              )
            })}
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
