import { useState } from 'preact/hooks'
import { useSort, SortHeader } from '../sort'
import { Plus, Trash2, Users2 } from 'lucide-preact'
import type { Portal } from './Devices'

export interface McGroup { id: string; name: string; mtype: number; users: number; devices: number; links?: Record<string, { rights?: number; name?: string }>; consent?: number; flags?: number; expireDevs?: number }

export function GroupsPage(props: { portal: Portal; groups: McGroup[]; devices: any[]; refresh: () => void }) {
  const { client } = props.portal
  const su = useSort(props.groups, { name: (g: McGroup) => g.name, devices: (g: McGroup) => g.devices, users: (g: McGroup) => g.users }, 'name')
  const [newName, setNewName] = useState('')
  const [confirmDel, setConfirmDel] = useState<McGroup | null>(null)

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

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead><tr class="text-ink-dim text-left border-b border-line">
            <SortHeader u={su} col="name" label="Group" cls="h-[var(--row-h)]" />
            <SortHeader u={su} col="devices" label="Devices" cls="w-24" />
            <SortHeader u={su} col="users" label="Members" cls="w-24" />
            <th class="px-3 font-medium w-20"></th>
          </tr></thead>
          <tbody>
            {props.groups.length === 0 && <tr><td colspan={4} class="p-6 text-center text-ink-dim">No device groups yet.</td></tr>}
            {su.sorted.map(g => (
              <tr key={g.id} class="h-[var(--row-h)] border-b border-line/50 last:border-0 hover:bg-hover">
                <td class="px-3 font-medium"><span class="flex items-center gap-2"><Users2 size={15} class="text-accent-hi" />{g.name}</span></td>
                <td class="px-3 tabular-nums">{props.devices.filter(d => d.groupId === g.id).length}</td>
                <td class="px-3 tabular-nums">{g.users}</td>
                <td class="px-3 text-right">
                  <button class="p-1.5 rounded-md text-ink-dim hover:text-bad hover:bg-raised" title="Delete group" onClick={() => setConfirmDel(g)}><Trash2 size={14} /></button>
                </td>
              </tr>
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
