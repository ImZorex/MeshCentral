import { useEffect, useState } from 'preact/hooks'
import { UserCog, UserPlus, Trash2, ShieldCheck, KeyRound, UserX, Eye, MousePointerClick, MessageSquare, Pencil, ChevronDown } from 'lucide-preact'
import type { Portal } from './Devices'
import { Card, inp } from '../ui'
import { useSort, SortHeader } from '../sort'
import { PwInput } from '../pw'
import { ROLES, ROLE_ORDER, deriveRole, type RoleId } from '../roles'

export interface McUser {
  id: string        // user//<name>
  username: string
  name: string
  email: string
  siteadmin: number | null
  disabled: boolean; totp?: boolean
  groupIds: string[]
}

// Union of a user's device rights across all group links (mesh docs hold the links).
function rightsOf(u: McUser, groups: any[]): number {
  let r = 0
  for (const g of groups) { const l = g.links?.[u.id]; if (l?.rights != null) r |= (l.rights >>> 0) }
  return r >>> 0
}

const ROLE_ICON: Record<string, any> = { admin: ShieldCheck, operator: MousePointerClick, viewer: Eye, custom: UserCog }

const INP = inp
function Fld(props: { label: string; req?: boolean; err?: string | false | null; children: any }) {
  return (
    <label class="grid gap-1 text-[12px] text-ink-dim">
      <span>{props.label} {props.req && <span class="text-bad">*</span>}</span>
      {props.children}
      {props.err ? <span class="text-[11px] text-bad">{props.err}</span> : null}
    </label>
  )
}

const LBL = 'grid gap-1 text-[12px] text-ink-dim'

export function UsersPage(props: { portal: Portal; users: McUser[]; groups: any[]; refresh: () => void }) {
  const { client } = props.portal
  const su = useSort(props.users, { username: (u: McUser) => u.username, name: (u: McUser) => u.name, email: (u: McUser) => u.email || '' }, 'name')
  const [add, setAdd] = useState<{ open: boolean; u: string; p: string; p2: string; name: string; email: string; role: RoleId; groups: Record<string, boolean> }>(
    { open: false, u: '', p: '', p2: '', name: '', email: '', role: 'viewer', groups: {} })
  const [addAttempt, setAddAttempt] = useState(false)

  // Destructive-action gate: server-verifies the acting admin's password before firing.
  const [gate, setGate] = useState<{ kind: 'del' | 'mfa'; u: McUser } | null>(null)
  const [gatePw, setGatePw] = useState('')
  const [gateErr, setGateErr] = useState<string | null>(null)
  const [gateBusy, setGateBusy] = useState(false)

  // Edit dialog (name, email, role, groups)
  const [edit, setEdit] = useState<{ open: boolean; u: McUser | null; name: string; email: string; role: RoleId; groups: Record<string, boolean> }>(
    { open: false, u: null, name: '', email: '', role: 'viewer', groups: {} })

  // P3c granular rights editor (adv = null until opened; overrides role presets on save)
  const SA_ITEMS: [number, string][] = [
    [1, 'Server backup'], [2, 'Manage users'], [4, 'Server restore'], [8, 'File access'], [16, 'Server update'],
    [32, 'Locked'], [64, 'No new groups'], [128, 'No mesh commands'], [256, 'User groups'], [512, 'Recordings'],
    [1024, 'Lock settings'], [2048, 'See all events'], [4096, 'No new devices'],
  ]
  const [adv, setAdv] = useState<{ bits: number, perGroup: Record<string, number> } | null>(null)

  async function runGate() {
    if (!client || !gate) return
    setGateBusy(true); setGateErr(null)
    // Server-side step-up check (verifypassword: read-only, session-safe)
    const off = client.on('verifypassword', (m: any) => {
      if (m.responseid !== 'spa-gate') return
      off()
      if (m.result !== 'ok') { setGateErr('Incorrect password'); setGateBusy(false); return }
      if (gate!.kind === 'del') removeNow(gate!.u)
      else resetMfaNow(gate!.u)
      setGate(null); setGatePw(''); setGateBusy(false)
    })
    client.send({ action: 'verifypassword', password: gatePw, responseid: 'spa-gate' })
    setTimeout(() => { off(); setGateBusy(false) }, 8000)
  }

  function create() {
    if (!client) return
    setAddAttempt(true)
    if (!add.u.trim() || !add.p || !add.name.trim() || !add.email.includes('@') || add.p !== add.p2) return
    const preset = ROLES[add.role]
    const meshids = Object.keys(add.groups).filter(k => add.groups[k])
    const uname = 'user//' + add.u.trim().toLowerCase()
    const off = client.on('adduser', (m: any) => {
      if (m.responseid !== 'spa') return
      if (m.result !== 'ok') { props.portal.toast('Create failed: ' + (m.err ?? m.result ?? '')); off(); props.refresh(); return }
      // adduser carries email; display name lands via edituser (server ignores name on adduser)
      client.send({ action: 'edituser', userid: uname, realname: add.name.trim(), responseid: 'spa-prof' })
      let done = 0
      if (meshids.length === 0) { props.portal.toast(`User created (${preset.label})`); off(); props.refresh(); return }
      const offm = client.on('addmeshuser', (x: any) => {
        if (x.responseid !== 'spa-groups') return
        if (++done >= meshids.length) { props.portal.toast(`User created (${preset.label})`); off(); offm(); props.refresh() }
      })
      for (const meshid of meshids) {
        client.send({ action: 'addmeshuser', meshid, userid: uname, meshadmin: preset.rights, responseid: 'spa-groups' })
      }
      setTimeout(() => { offm(); off(); props.refresh() }, 8000)
    })
    client.send({
      action: 'adduser', username: add.u.trim(), pass: add.p, email: add.email.trim(),
      siteadmin: preset.siteadmin, responseid: 'spa',
    })
    setTimeout(() => off(), 10000)
    setAdd({ open: false, u: '', p: '', p2: '', name: '', email: '', role: 'viewer', groups: {} }); setAddAttempt(false)
  }

  function saveEdit() {
    if (!client || !edit.u) return
    const off = client.on('edituser', (m: any) => {
      if (m.responseid !== 'spa-edit') return
      off()
      const want = Object.keys(edit.groups).filter(k => edit.groups[k])
      const have = edit.u!.groupIds
      const self = edit.u!
      const toAdd = want.filter(g => !have.includes(g))
      const toDel = have.filter(g => !want.includes(g))
      const pending = toAdd.length + toDel.length
      if (pending === 0) { props.portal.toast('User updated'); props.refresh(); return }
      let finished = 0
      const done1 = () => { if (++finished >= pending) { props.portal.toast('User updated'); props.refresh(); offm(); offr() } }
      const offm = client.on('addmeshuser', done1)
      const offr = client.on('removemeshuser', done1)
      for (const meshid of toAdd) client.send({ action: 'addmeshuser', meshid, userid: self.id, meshadmin: (adv != null && adv.perGroup[meshid] != null) ? adv.perGroup[meshid] : ROLES[edit.role].rights })
      for (const meshid of toDel) client.send({ action: 'removemeshuser', meshid, userid: self.id })
      setTimeout(() => { offm(); offr(); props.refresh() }, 8000)
    })
    client.send({ action: 'edituser', userid: edit.u.id, realname: edit.name.trim(), email: edit.email.trim(), siteadmin: adv != null ? adv.bits : ROLES[edit.role].siteadmin, responseid: 'spa-edit' })
    setTimeout(() => { off(); props.refresh() }, 9000)
    setEdit({ open: false, u: null, name: '', email: '', role: 'viewer', groups: {} }); setAdv(null)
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

  function resetMfaNow(u: McUser) {
    if (!client) return
    const off = client.on('edituser', (m: any) => { if (m.responseid === 'spa-mfa') { props.portal.toast(m.result === 'ok' ? '2FA cleared for ' + u.name : 'Reset failed'); props.refresh(); off() } })
    client.send({ action: 'edituser', userid: u.id, removeMultiFactor: true, responseid: 'spa-mfa' })
    setTimeout(() => off(), 8000)
  }

  function removeNow(u: McUser) {
    if (!client) return
    const off = client.on('deleteuser', (m: any) => { if (m.responseid === 'spa') { props.portal.toast(m.result === 'ok' ? 'User removed' : 'Delete failed: ' + String(m.result ?? '').replace(/^Error: */, '')); props.refresh(); off() } })
    client.send({ action: 'deleteuser', userid: u.id, responseid: 'spa' })
    setTimeout(() => off(), 8000)
  }

  const addValid = add.u.trim() && add.p && add.p === add.p2 && add.name.trim() && add.email.includes('@')
  const fld = INP
  const lbl = LBL

  return (
    <div class="grid gap-[var(--gap)]">
      <div class="flex justify-end">
        <button onClick={() => setAdd({ ...add, open: !add.open })} class="h-[var(--input-h)] px-3 rounded-md bg-accent hover:bg-accent-hi text-white text-[13px] font-medium flex items-center gap-1.5"><UserPlus size={14} /> New user</button>
      </div>

      {add.open && (
        <div class="max-w-5xl"><Card title="New user" icon={<UserPlus size={14} class="text-accent-hi" />}>
          <div class="grid gap-3">
          <div class="grid grid-cols-2 gap-x-4 gap-y-2">
            <Fld label="Username" req err={addAttempt && !add.u.trim() ? 'Required' : null}>
              <input class={fld} value={add.u} onInput={(e) => setAdd({ ...add, u: (e.target as HTMLInputElement).value })} />
            </Fld>
            <Fld label="Display name" req err={addAttempt && !add.name.trim() ? 'Required' : null}>
              <input class={fld} value={add.name} onInput={(e) => setAdd({ ...add, name: (e.target as HTMLInputElement).value })} />
            </Fld>
            <Fld label="Email" req err={addAttempt && !add.email.includes('@') ? 'A valid email is required' : null}>
              <input class={fld} value={add.email} onInput={(e) => setAdd({ ...add, email: (e.target as HTMLInputElement).value })} placeholder="you@example.com" />
            </Fld>
            <Fld label="Role">
              <select class={fld} value={add.role} onChange={(e) => setAdd({ ...add, role: (e.target as HTMLSelectElement).value as RoleId })}>
                {ROLE_ORDER.map(r => <option value={r}>{ROLES[r].label} — {ROLES[r].blurb}</option>)}
              </select>
            </Fld>
            <Fld label="Password" req>
              <PwInput cls={fld} autocomplete="new-password" value={add.p} setValue={(v) => setAdd({ ...add, p: v })} />
            </Fld>
            <Fld label="Confirm password" req err={addAttempt && add.p !== add.p2 ? 'Passwords do not match' : null}>
              <PwInput cls={fld} autocomplete="new-password" value={add.p2} setValue={(v) => setAdd({ ...add, p2: v })} />
            </Fld>
            <div class="col-span-2 mt-1.5">
            <GroupPicker groups={props.groups} sel={add.groups} set={(g: Record<string, boolean>) => setAdd({ ...add, groups: g })} />
            </div>
          </div>
          {addAttempt && !addValid && <div class="text-[12px] text-bad">Username, display name, a valid email and matching passwords are all required.</div>}
          <div class="flex justify-end gap-2">
            <button onClick={() => { setAdd({ ...add, open: false }); setAddAttempt(false) }} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
            <button onClick={create} class="h-8 px-4 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium">Create</button>
          </div>
          </div>

        </Card></div>
      )}

      <div class="rounded-card border border-line bg-surface overflow-hidden">
        <table class="w-full text-[13px]">
          <thead><tr class="text-ink-dim text-left border-b border-line">
            <SortHeader u={su} col="username" label="Username" cls="h-[var(--row-h)]" />
            <SortHeader u={su} col="name" label="Display name" />
            <SortHeader u={su} col="email" label="Email" />
            <th class="px-3 font-medium w-36 h-[var(--row-h)]">Role</th>
            <th class="px-3 font-medium h-[var(--row-h)]">Device Groups</th>
            <th class="px-3 font-medium w-40 text-right h-[var(--row-h)]">Actions</th>
          </tr></thead>
          <tbody>
            {su.sorted.map(u => {
              const role = deriveRole(u.siteadmin, rightsOf(u, props.groups))
              const Icon = ROLE_ICON[role] ?? UserCog
              return (
              <tr key={u.id} class={`h-[var(--row-h)] border-b border-line/50 last:border-0 hover:bg-hover ${u.disabled ? 'opacity-50' : ''}`}>
                <td class="px-3 font-medium"><span class="flex items-center gap-2"><UserCog size={15} class="text-ink-dim" />{u.username}{u.disabled && <span class="text-[11px] text-bad border border-bad/40 rounded px-1">disabled</span>}{u.totp && <span class="text-[10px] text-ok border border-ok/40 rounded px-1" title="Two-factor enabled">2FA</span>}</span></td>
                <td class="px-3 text-ink-dim">{u.name}</td>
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
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Edit user" onClick={() => setEdit({ open: true, u, name: u.name, email: u.email, role: role === 'custom' ? 'viewer' : role, groups: Object.fromEntries(props.groups.map((g: any) => [g.id, u.groupIds.includes(g.id)])) })}><Pencil size={14} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-ink" title="Reset 2FA (requires your password)" onClick={() => { setGatePw(''); setGateErr(null); setGate({ kind: 'mfa', u }) }}><KeyRound size={14} /></button>
                    <button class="p-1.5 rounded-md hover:bg-raised hover:text-bad" title="Remove user (requires your password)" onClick={() => { setGatePw(''); setGateErr(null); setGate({ kind: 'del', u }) }}><Trash2 size={14} /></button>
                  </span>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {edit.open && edit.u && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setEdit({ ...edit, open: false })}>
          <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] max-w-5xl grid gap-3" onClick={(e) => e.stopPropagation()}>
            <div class="font-semibold text-[14px] flex items-center gap-2"><UserCog size={15} class="text-accent-hi" /> Edit user — {edit.u.name}</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-2">
              <Fld label="Display name" req><input class={fld} value={edit.name} onInput={(e) => setEdit({ ...edit, name: (e.target as HTMLInputElement).value })} /></Fld>
              <Fld label="Email" req><input class={fld} value={edit.email} onInput={(e) => setEdit({ ...edit, email: (e.target as HTMLInputElement).value })} /></Fld>
              <Fld label="Role"><select class={fld} value={edit.role} onChange={(e) => setEdit({ ...edit, role: (e.target as HTMLSelectElement).value as RoleId })}>
                  {ROLE_ORDER.map(r => <option value={r}>{ROLES[r].label}</option>)}
                </select></Fld>
              <GroupPicker groups={props.groups} sel={edit.groups} set={(g: Record<string, boolean>) => setEdit({ ...edit, groups: g })} />
              <div class="col-span-2 grid gap-2 pt-1 border-t border-line/50">
                <label class="flex items-center gap-2 text-[12px] text-ink-dim"><input type="checkbox" checked={adv != null} onChange={() => {
                  if (adv == null && edit.u != null) { const per: Record<string, number> = { }; for (const g0 of props.groups) { const lr = g0.links?.[edit.u!.id]?.rights; if (lr != null) per[g0.id] = lr } setAdv({ bits: edit.u.siteadmin ?? 0, perGroup: per }) } else setAdv(null)
                } } /> Granular rights (overrides the role preset)</label>
                {adv != null && edit.u != null && (
                  <div class="grid gap-2">
                    <label class="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={adv.bits === 0xFFFFFFFF} onChange={(e: any) => setAdv({ ...adv, bits: e.target.checked ? 0xFFFFFFFF : 0 })} /> Full administrator</label>
                    {adv.bits !== 0xFFFFFFFF && adv.bits !== 0 && <div class="grid grid-cols-3 gap-x-4 gap-y-1 pl-5">
                      {SA_ITEMS.map(([b, l]) => <label key={b} class="text-[11px] flex items-center gap-1.5 text-ink-dim"><input type="checkbox" checked={(adv.bits & b) !== 0} onChange={(e: any) => setAdv({ ...adv, bits: e.target.checked ? adv.bits | b : adv.bits & ~b })} /> {l}</label>)}
                    </div>}
                    {adv.bits === 0 && <div class="pl-5 text-[11px] text-ink-dim">No server-level rights — ordinary user.</div>}
                    <div class="grid gap-1 pl-5">
                      {props.groups.filter(g0 => g0.links?.[edit.u!.id] != null).map(g0 => (
                        <label key={g0.id} class="flex items-center gap-2 text-[11px] text-ink-dim"><span class="w-44 truncate">{g0.name}</span>
                          <select class="h-6 px-1 rounded-md bg-raised border border-line text-[11px]" value={adv.perGroup[g0.id] ?? 0}
                            onInput={(e: any) => setAdv({ ...adv, perGroup: { ...adv.perGroup, [g0.id]: parseInt(e.target.value) } })}>
                            <option value={0}>None</option><option value={256}>View only</option><option value={72}>Operator</option><option value={4294967295}>Full</option>
                          </select></label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <button onClick={() => setEdit({ ...edit, open: false })} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button disabled={!edit.name.trim() || !edit.email.includes('@')} onClick={saveEdit} class="h-[var(--input-h)] px-4 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[13px] font-medium">Save</button>
            </div>
          </div>
        </div>
      )}

      {gate && (
        <div class="fixed inset-0 z-30 bg-black/40 flex items-center justify-center" onClick={() => setGate(null)}>
          <div class="rounded-card border border-line bg-surface p-[var(--pad-card)] max-w-5xl w-full grid gap-3" onClick={(e) => e.stopPropagation()}>
            <div class={`font-semibold text-[14px] flex items-center gap-2 ${gate.kind === 'del' ? 'text-bad' : 'text-warn'}`}>
              {gate.kind === 'del' ? <><UserX size={15} /> Remove user “{gate.u.name}”?</> : <><KeyRound size={15} /> Clear 2FA for “{gate.u.name}”?</>}
            </div>
            <p class="text-[13px] text-ink-dim">{gate.kind === 'del' ? 'All sessions and tokens for this account are revoked immediately.' : 'The account will fall back to password-only login until re-enrolled.'}</p>
            <label class={lbl}>Confirm with YOUR password
              <PwInput cls={fld} value={gatePw} setValue={setGatePw} onEnter={() => { if (gatePw) runGate() }} autofocus />
            </label>
            {gateErr && <div class="text-[12px] text-bad">{gateErr} — note: wrong attempts also count against the server login-failure limit.</div>}
            <div class="flex justify-end gap-2">
              <button onClick={() => setGate(null)} class="h-[var(--input-h)] px-3 rounded-md border border-line text-[13px] hover:bg-hover">Cancel</button>
              <button disabled={!gatePw || gateBusy} onClick={runGate}
                class={`h-[var(--input-h)] px-4 rounded-md text-white text-[13px] font-medium disabled:opacity-40 ${gate.kind === 'del' ? 'bg-bad' : 'bg-warn hover:opacity-90'}`}>{gateBusy ? 'Verifying…' : gate.kind === 'del' ? 'Remove' : 'Clear 2FA'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function GroupPicker({ groups, sel, set }: { groups: any[]; sel: Record<string, boolean>; set: (g: Record<string, boolean>) => void }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const off = () => setOpen(false)
    window.addEventListener('mousedown', off)
    return () => window.removeEventListener('mousedown', off)
  }, [open])
  const count = Object.keys(sel).filter(k => sel[k]).length
  return (
    <div class={LBL + ' relative'} onMouseDown={(e) => e.stopPropagation()}>
      <span>Device groups</span>
      <button type="button" onClick={() => setOpen(!open)}
        class="h-[var(--input-h)] px-2 rounded-md bg-raised border border-line text-[13px] text-ink w-full flex items-center gap-2">
        <span class="flex-1 text-left">{count ? `${count} selected` : 'None'}</span>
        <ChevronDown size={13} class={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>
      {open && (
        <div class="absolute z-10 mt-1 w-64 rounded-md border border-line bg-surface shadow-lg py-1 max-h-60 overflow-auto">
          {groups.length === 0 && <div class="px-3 py-2 text-[12px] text-ink-dim">No device groups</div>}
          {groups.map((g: any) => (
            <label key={g.id} class="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-hover cursor-pointer">
              <input type="checkbox" checked={!!sel[g.id]} onChange={(e) => set({ ...sel, [g.id]: (e.target as HTMLInputElement).checked })} />
              {g.name}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
