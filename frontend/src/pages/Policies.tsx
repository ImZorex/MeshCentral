import { useEffect, useState } from 'preact/hooks'
import { askConfirm } from '../confirm'
import { ShieldCheck, Plus, Pencil, Trash2 } from 'lucide-preact'
import type { Portal } from './Devices'
import { Card, inp, btn, btnGhost } from '../ui'

// P3d: agent-policy library (named install-flag sets applied to device groups).
// Server: meshuser getpolicylist/createnewpolicy/editpolicy/removepolicy (db type 'policy', policytype 2).
interface McPolicy { _id: string; name: string; created?: number; data?: { installflags?: number; tag?: string } }

export function PoliciesPage(props: { portal: Portal; groups: { id: string; name: string; agentPolicyId?: string; agentPolicy?: { name?: string } }[] }) {
  const { client, toast } = props.portal
  const [list, setList] = useState<McPolicy[]>([])
  const [edit, setEdit] = useState<{ open: boolean; p: McPolicy | null; name: string; flags: string; tag: string }>({ open: false, p: null, name: '', flags: '0', tag: '' })

  useEffect(() => {
    if (!client) return
    const off = client.on('policylist', (m: any) => { if (Array.isArray(m.policies)) setList(m.policies) })
    client.send({ action: 'getpolicylist' })
    const t = setInterval(() => client.send({ action: 'getpolicylist' }), 15000)  // keep fresh; listener lives with the page
    return () => { off(); clearInterval(t) }
  }, [client])

  const usersOf = (pid: string) => props.groups.filter(g => g.agentPolicyId === pid)

  function save() {
    if (!client || !edit.name.trim()) return
    const data: any = { installflags: parseInt(edit.flags) || 0 }
    if (edit.tag.trim()) data.tag = edit.tag.trim()
    const act = edit.p ? 'editpolicy' : 'createnewpolicy'
    const off = client.on(act, (m: any) => { if (m.responseid !== 'spa-pol') return; off(); toast(edit.p ? 'Policy updated' : 'Policy created'); client.send({ action: 'getpolicylist' }) })
    client.send({ action: act, ...(edit.p ? { policyid: edit.p._id } : {}), name: edit.name.trim(), data, responseid: 'spa-pol' })
    setTimeout(() => { off(); client.send({ action: 'getpolicylist' }) }, 2500)
    setEdit({ open: false, p: null, name: '', flags: '0', tag: '' })
  }
  function del(p: McPolicy) {
    if (!client) return
    askConfirm({ title: 'Delete Policy', body: 'Delete policy "' + p.name + '"? Groups using it fall back to default install flags.', danger: true, yesLabel: 'Delete' }).then((ok: boolean) => {
      if (!ok) return
    client.send({ action: 'removepolicy', policyid: p._id })
    toast('Policy removed'); setTimeout(() => client.send({ action: 'getpolicylist' }), 800)
    })
  }

  return (
    <div class="grid gap-[var(--gap)] max-w-5xl">
      <Card title="Agent policies" icon={<ShieldCheck size={14} class="text-accent-hi" />}>
        <div class="grid gap-3">
          <div class="text-[13px] text-ink-dim">Named agent-install settings (install flags + tag) applied to device groups. Edit the group to map a policy. Flags semantics: agent installer flags baked into the download link (0 = defaults).</div>
          <table class="text-[13px] w-full">
            <thead><tr class="text-left text-[12px] text-ink-dim border-b border-line">
              <th class="px-2 font-medium">Name</th><th class="px-2 font-medium">Install flags</th><th class="px-2 font-medium">Tag</th><th class="px-2 font-medium">Groups using</th><th class="px-2 font-medium" />
            </tr></thead>
            <tbody>
              {list.map(p => (
                <tr key={p._id} class="border-b border-line/40">
                  <td class="px-2 py-1.5">{p.name}</td>
                  <td class="px-2 py-1.5 font-mono text-[12px] text-ink-dim">{p.data?.installflags ?? 0}</td>
                  <td class="px-2 py-1.5 font-mono text-[12px] text-ink-dim">{p.data?.tag ?? '—'}</td>
                  <td class="px-2 py-1.5 text-[12px] text-ink-dim">{usersOf(p._id).map(g => g.name).join(', ') || '—'}</td>
                  <td class="px-2 py-1.5 text-right whitespace-nowrap">
                    <button class="p-1.5 rounded-md hover:bg-raised" title="Edit policy" onClick={() => setEdit({ open: true, p, name: p.name, flags: String(p.data?.installflags ?? 0), tag: p.data?.tag ?? '' })}><Pencil size={14} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Delete policy" onClick={() => del(p)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colspan={5} class="p-5 text-center text-ink-dim">No policies yet — create one to standardize agent installs across groups.</td></tr>}
            </tbody>
          </table>
          <div class="flex justify-end">
            <button onClick={() => setEdit({ open: true, p: null, name: '', flags: '0', tag: '' })} class={btn + ' text-[13px] font-medium'}><Plus size={14} /> New policy</button>
          </div>
        </div>
      </Card>

      {edit.open && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setEdit({ open: false, p: null, name: '', flags: '0', tag: '' })}>
          <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] max-w-md w-[92vw] grid gap-3" onClick={e => e.stopPropagation()}>
            <div class="font-semibold text-[14px] flex items-center gap-2"><ShieldCheck size={15} class="text-accent-hi" /> {edit.p ? 'Edit policy' : 'New agent policy'}</div>
            <label class="grid gap-1 text-[12px] text-ink-dim"><span>Name <span class="text-bad">*</span></span><input class={inp} value={edit.name} onInput={(e) => setEdit({ ...edit, name: (e.target as HTMLInputElement).value })} /></label>
            <label class="grid gap-1 text-[12px] text-ink-dim"><span>Install flags (integer)</span><input class={inp + ' font-mono'} value={edit.flags} onInput={(e) => setEdit({ ...edit, flags: (e.target as HTMLInputElement).value })} /></label>
            <label class="grid gap-1 text-[12px] text-ink-dim"><span>Tag (alphanumeric, optional)</span><input class={inp} value={edit.tag} onInput={(e) => setEdit({ ...edit, tag: (e.target as HTMLInputElement).value })} /></label>
            <div class="flex justify-end gap-2">
              <button class={btnGhost} onClick={() => setEdit({ open: false, p: null, name: '', flags: '0', tag: '' })}>Cancel</button>
              <button disabled={!edit.name.trim()} onClick={save} class={btn + ' text-[13px] font-medium'}>Save policy</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
