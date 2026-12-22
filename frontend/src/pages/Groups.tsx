import { useState } from 'preact/hooks'
import { useSort, SortHeader } from '../sort'
import { Plus, Trash2, Users2, ChevronDown, ChevronRight, UserPlus, X, Bell } from 'lucide-preact'
import { MR, FULL } from '../roles'
import type { Portal } from './Devices'
import type { McUser } from './Users'

export interface McGroup { id: string; name: string; mtype: number; users: number; devices: number; links?: Record<string, { rights?: number; name?: string }>; consent?: number; flags?: number; expireDevs?: number }

// Mesh-right presets mirror the server's MESHRIGHT_* semantics (agents/meshcore.js).
const PRESETS: { label: string; v: number }[] = [
  { label: 'View only', v: MR.VIEWONLY },
  { label: 'Operator', v: MR.REMOTECONTROL | MR.WAKE },
  { label: 'Full', v: FULL },
]
function presetFor(rights: number) {
  const m = rights >>> 0
  for (const p of PRESETS) if (p.v >>> 0 === m) return p.v >>> 0
  return null // custom — shown as hex-free generic
}
function rightsLabel(rights: number) {
  const m = (rights >>> 0)
  if (m === (FULL >>> 0)) return 'Full'
  if (m === (MR.VIEWONLY >>> 0)) return 'View only'
  if (m === ((MR.REMOTECONTROL | MR.WAKE) >>> 0)) return 'Operator'
  return 'Custom'
}

export function GroupsPage(props: { portal: Portal; groups: McGroup[]; devices: any[]; users: McUser[]; refresh: () => void }) {
  const { client } = props.portal
  const su = useSort(props.groups, { name: (g: McGroup) => g.name, devices: (g: McGroup) => g.devices, users: (g: McGroup) => g.users }, 'name')
  const [newName, setNewName] = useState('')
  const [confirmDel, setConfirmDel] = useState<McGroup | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [addUser, setAddUser] = useState('')
  const [addRights, setAddRights] = useState<number>(MR.VIEWONLY >>> 0)

  function create() {
    if (!client || !newName.trim()) return
    const off = client.on('createmesh', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' || m.mesh ? 'Group created' : 'Create failed: ' + (m.result ?? '')); props.refresh(); off() } })
    client.send({ action: 'createmesh', meshname: newName.trim(), meshtype: 2, responseid: 'spa' })
    setTimeout(() => off(), 8000)
    setNewName('')
  }

  function remove(g: McGroup) {
    if (!client) return
    const off = client.on('deletemesh', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? 'Group deleted' : 'Delete failed'); props.refresh(); off() } })
    client.send({ action: 'deletemesh', meshid: g.id, responseid: 'spa' })
    setTimeout(() => off(), 8000)
    setConfirmDel(null)
  }

  function addMember(g: McGroup) {
    if (!client || !addUser) return
    const uid = addUser.startsWith('user//') ? addUser : 'user//' + addUser
    const off = client.on('addmeshuser', (m: any) => {
      if (m.responseid === 'spa-members') { const ok = m.success > 0 || /^(Added user|ok)/i.test(String(m.result ?? '')); props.portal.toast(ok ? 'Member added' : 'Add failed: ' + (m.result ?? '')); props.refresh(); off() }
    })
    client.send({ action: 'addmeshuser', meshid: g.id, userid: uid, meshadmin: addRights, responseid: 'spa-members' })
    setTimeout(() => off(), 8000)
    setAddUser('')
  }

  function setRights(g: McGroup, uid: string, rights: number) {
    if (!client) return
    const off = client.on('addmeshuser', (m: any) => {
      if (m.responseid === 'spa-members') { const ok = m.success > 0 || /^(Added user|ok)/i.test(String(m.result ?? '')); props.portal.toast(ok ? 'Rights updated' : 'Update failed: ' + (m.result ?? '')); props.refresh(); off() }
    })
    // Re-issuing addmeshuser for an existing link updates its rights in place (meshuser.js).
    client.send({ action: 'addmeshuser', meshid: g.id, userid: uid, meshadmin: rights, responseid: 'spa-members' })
    setTimeout(() => off(), 8000)
  }

  function notifyGroup(g: McGroup, msg: string) {
    if (!client || !msg.trim()) return
    const off = client.on('userbroadcast', (m: any) => {
      if (m.responseid === 'spa-members') { props.portal.toast(m.result === 'ok' ? 'Notification sent to group' : 'Send failed: ' + (m.result ?? '')); off() }
    })
    // userbroadcast targets exactly the members of one mesh (meshuser.js:1452-1478)
    client.send({ action: 'userbroadcast', msg: msg.trim(), target: g.id, maxtime: 15, responseid: 'spa-members' })
    setTimeout(() => off(), 8000)
  }

  function removeMember(g: McGroup, uid: string) {
    if (!client) return
    const off = client.on('removemeshuser', (m: any) => {
      if (m.responseid === 'spa-members') { props.portal.toast(m.result === 'ok' ? 'Member removed' : 'Remove failed'); props.refresh(); off() }
    })
    client.send({ action: 'removemeshuser', meshid: g.id, userid: uid, responseid: 'spa-members' })
    setTimeout(() => off(), 8000)
  }

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead><tr class="text-ink-dim text-left border-b border-line">
            <th class="px-3 font-medium w-8 h-[var(--row-h)]"></th>
            <SortHeader u={su} col="name" label="Group" />
            <SortHeader u={su} col="devices" label="Devices" cls="w-24" />
            <SortHeader u={su} col="users" label="Members" cls="w-24" />
            <th class="px-3 font-medium w-20 h-[var(--row-h)]"></th>
          </tr></thead>
          <tbody>
            {props.groups.length === 0 && <tr><td colspan={5} class="p-6 text-center text-ink-dim">No device groups yet.</td></tr>}
            {su.sorted.map(g => (
              <FragmentGroup key={g.id} g={g} open={open === g.id}
                onToggle={() => setOpen(open === g.id ? null : g.id)}
                users={props.users} onDelete={() => setConfirmDel(g)}
                onAdd={addMember} addUser={addUser} setAddUser={setAddUser} addRights={addRights} setAddRights={setAddRights}
                onSetRights={setRights} onRemoveMember={removeMember} devices={props.devices}
                onNotify={notifyGroup} />
            ))}
          </tbody>
        </table>
      </div>

      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] flex items-center gap-2 max-w-md">
        <input value={newName} onInput={(e) => setNewName((e.target as HTMLInputElement).value)} placeholder="New group name"
          class="flex-1 h-[var(--input-h)] px-3 rounded-md bg-raised border border-line text-[13px] focus:outline-none focus:border-accent" />
        <button onClick={create} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><Plus size={14} /> Create</button>
      </div>

      {confirmDel && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setConfirmDel(null)}>
          <div class="rounded-card border border-line bg-surface p-5 max-w-sm grid gap-3" onClick={(e) => e.stopPropagation()}>
            <div class="font-semibold text-[14px] text-bad flex items-center gap-2"><Trash2 size={15} /> Delete group “{confirmDel.name}”?</div>
            <p class="text-[13px] text-ink-dim">Devices in this group will become unassigned. This cannot be undone.</p>
            <div class="flex justify-end gap-2">
              <button onClick={() => setConfirmDel(null)} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button onClick={() => remove(confirmDel)} class="h-[var(--input-h)] px-3 rounded-md bg-bad text-white text-[13px] font-medium">Delete group</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function FragmentGroup(p: any) {
  const g: McGroup = p.g
  const [notifyMsg, setNotifyMsg] = useState('')
  const members = Object.keys(g.links || {}).filter(k => k.startsWith('user//'))
  const candidates = p.users.filter((u: McUser) => !members.includes(u.id))
  return (
    <>
      <tr class="h-[var(--row-h)] border-b border-line/50 hover:bg-hover cursor-pointer" onClick={() => p.onToggle()}>
        <td class="pl-3 text-ink-dim">{p.open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
        <td class="px-3 font-medium"><span class="flex items-center gap-2"><Users2 size={15} class="text-accent-hi" />{g.name}</span></td>
        <td class="px-3 tabular-nums">{p.devices.filter((d: any) => d.groupId === g.id).length}</td>
        <td class="px-3 tabular-nums">{members.length}</td>
        <td class="px-3 text-right" onClick={(e: any) => e.stopPropagation()}>
          <button class="p-1.5 rounded-md text-ink-dim hover:text-bad hover:bg-raised" title="Delete group" onClick={() => p.onDelete()}><Trash2 size={14} /></button>
        </td>
      </tr>
      {p.open && (
        <tr class="border-b border-line/50"><td colspan={5} class="bg-raised/40 px-6 py-3">
          <div class="grid gap-2 max-w-2xl">
            {members.length === 0 && <div class="text-[12px] text-ink-dim">No members yet.</div>}
            {members.map(uid => {
              const u = p.users.find((x: McUser) => x.id === uid)
              const rights = (g.links?.[uid]?.rights ?? 0) >>> 0
              return (
                <div key={uid} class="flex items-center gap-2 text-[13px]">
                  <span class="w-40 truncate font-medium" title={uid}>{u ? u.name : uid.replace('user//', '')}</span>
                  <select class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] text-ink" value={rights}
                    onClick={(e: any) => e.stopPropagation()}
                    onInput={(e: any) => { e.stopPropagation(); p.onSetRights(g, uid, Number((e.target as HTMLSelectElement).value) >>> 0) }}>
                    <option value={0}>— none —</option>
                    {PRESETS.map(x => <option value={x.v >>> 0}>{x.label}</option>)}
                    {presetFor(rights) === null && <option value={rights}>{rightsLabel(rights)}</option>}
                  </select>
                  <button class="p-1 rounded text-ink-dim hover:text-bad" title="Remove member"
                    onClick={(e: any) => { e.stopPropagation(); p.onRemoveMember(g, uid) }}><X size={13} /></button>
                </div>
              )
            })}
            {candidates.length > 0 && (
              <div class="flex items-center gap-2 pt-1 border-t border-line/40" onClick={(e: any) => e.stopPropagation()}>
                <select class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] text-ink" value={p.addUser}
                  onInput={(e: any) => p.setAddUser((e.target as HTMLSelectElement).value)}>
                  <option value="">Add member…</option>
                  {candidates.map((u: McUser) => <option value={u.id}>{u.name}</option>)}
                </select>
                <select class="h-7 px-2 rounded-md bg-raised border border-line text-[12px] text-ink" value={p.addRights}
                  onInput={(e: any) => p.setAddRights(Number((e.target as HTMLSelectElement).value) >>> 0)}>
                  {PRESETS.map(x => <option value={x.v >>> 0}>{x.label}</option>)}
                </select>
                <button disabled={!p.addUser} onClick={() => p.onAdd(g)}
                  class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium flex items-center gap-1"><UserPlus size={13} /> Add</button>
              </div>
            )}
            <div class="flex items-center gap-2 pt-1 border-t border-line/40" onClick={(e: any) => e.stopPropagation()}>
              <input value={notifyMsg} placeholder="Notify all group members…"
                onInput={(e: any) => setNotifyMsg((e.target as HTMLInputElement).value)}
                class="flex-1 h-7 px-2 rounded-md bg-raised border border-line text-[12px] text-ink focus:outline-none focus:border-accent" />
              <button disabled={!notifyMsg.trim()} onClick={() => { p.onNotify(g, notifyMsg); setNotifyMsg('') }}
                class="h-7 px-2.5 rounded-md border border-line hover:bg-hover disabled:opacity-40 text-[12px] font-medium flex items-center gap-1"><Bell size={13} /> Send</button>
            </div>
          </div>
        </td></tr>
      )}
    </>
  )
}
