import { useState, useEffect } from 'preact/hooks'
import { useSort, SortHeader } from '../sort'
import { Plus, Trash2, Users2, ChevronDown, ChevronRight, UserPlus, X, Bell } from 'lucide-preact'
import { MR, FULL } from '../roles'
import type { Portal } from './Devices'
import type { McUser } from './Users'

export interface McGroup { id: string; name: string; mtype: number; users: number; devices: number; links?: Record<string, { rights?: number; name?: string }>; consent?: number; flags?: number; expireDevs?: number; amt?: { type: number; password?: string | number; badpass?: number; ccm?: number; cirasetup?: number; wifisync?: number; wifiprofiles?: any[] } }

// Mesh-right presets mirror the server's MESHRIGHT_* semantics (agents/meshcore.js).
const AMT_TYPES = ['No policy', 'Deactivate', 'Simple Client Control Mode (CCM)', 'Enterprise Activation (ACM)', 'Fully automatic']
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
  const { client, toast } = props.portal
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

  function setAmtPolicy(g: McGroup, pol: any) {
    if (!client) return
    const off = client.on('event', (m: any) => {
      const e = m.event
      if (e && e.etype === 'mesh' && (e.meshid === g.id || e._id === g.id)) { props.portal.toast('AMT policy saved — connected agents will apply it'); props.refresh(); off() }
    })
    client.send({ action: 'meshamtpolicy', meshid: g.id, amtpolicy: pol, responseid: 'spa-amt' })
    setTimeout(() => off(), 8000)
  }
  const [pols, setPols] = useState<{ _id: string, name: string }[]>([])
  useEffect(() => {
    if (!client) return
    const off = client.on('policylist', (m: any) => { if (Array.isArray(m.policies)) setPols(m.policies) })
    const offm = client.on('meshes', () => client.send({ action: 'getpolicylist' }))
    client.send({ action: 'getpolicylist' })
    return () => { off(); offm() }
  }, [client])
  function setAgentPolicy(g: McGroup, pid: string | null) {
    if (!client) return
    client.send({ action: 'editmesh', meshid: g.id, agentpolicyid: pid == null ? '*' : pid })
    props.refresh ? props.refresh() : null
    toast(pid == null ? 'Agent policy removed from group' : 'Agent policy mapped to group')
  }

  const [invite, setInvite] = useState<{ gid: string, url?: string, code?: string, codes?: string[], error?: string } | null>(null)
  function requestInvite(g: McGroup) {
    if (!client) return
    const off = client.on('invitationlink', (m: any) => { off(); setInvite({ gid: g.id, url: m.url != null && m.url.startsWith('/') ? (location.origin + m.url) : m.url, code: m.code, codes: m.codes, error: m.error }) })
    client.send({ action: 'getinvitationlink', meshid: g.id })
    setTimeout(() => off(), 8000)
  }
  function setInviteCode(g: McGroup, code: string | null) {
    if (!client) return
    const off = client.on('editmesh', (m: any) => { if (m.responseid !== 'spa-invite') return; off(); props.portal.toast(m.result === 'ok' || m.error == null ? (code == null ? 'Invite codes cleared' : 'Invite code set') : 'Invite change failed: ' + (m.err ?? '')); requestInvite(g) })
    client.send({ action: 'editmesh', meshid: g.id, invite: code == null ? '*' : { codes: [code], flags: 0, ag: 0 }, responseid: 'spa-invite' })
    setTimeout(() => { off(); requestInvite(g) }, 2500) // the write path does not always echo; re-query regardless
  }

  function setConsent(g: McGroup, consent: number, flags: number, expireDevs: number) {
    if (!client) return
    client.send({ action: 'editmesh', meshid: g.id, consent, flags, expireDevs, responseid: 'spa-consent' })
  }
  function downloadSetupBin(args: { oldmebxpass: string; newmebxpass: string; baremetal?: boolean }) {
    if (!client) return
    let done = false
    const off = client.on('amtsetupbin', (m: any) => {
      done = true; off()
      if (m.file) {
        const bin = atob(m.file); const arr = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([arr])); a.download = 'setup.bin'; a.click()
        props.portal.toast('setup.bin downloaded')
      } else props.portal.toast('setup.bin failed — check MEBx passwords (8–16 chars)')
    })
    client.send({ action: 'amtsetupbin', responseid: 'spa-bin', ...args })
    setTimeout(() => { if (!done) { off(); props.portal.toast('No setup.bin reply — server lacks an AMT activation certificate') } }, 9000)
  }
  function scanAmt(range: string) {
    if (!client) return
    // Results arrive wrapped: {action:'event', event:{action:'scanamtdevice', results}} — not a top-level frame
    const off = client.on('event', (m: any) => {
      const e: any = m.event || {}
      if (e.action !== 'scanamtdevice') return
      const found = Object.keys(e.results ?? {}).length
      props.portal.toast(found ? `AMT scan found ${found} device(s)` : 'AMT scan finished — no unconfigured devices in range')
      off()
    })
    client.send({ action: 'scanamtdevice', range })
    props.portal.toast('Wired AMT (RMCP) scan requested')
    setTimeout(() => off(), 30000)
  }
  function importAmt(g: McGroup, amtdevices: any) {
    if (!client) return
    client.send({ action: 'importamtdevices', meshid: g.id, amtdevices })
    props.portal.toast('AMT device import sent')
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
                onNotify={notifyGroup} onAmtPolicy={setAmtPolicy} onConsent={setConsent}
                invite={invite && invite.gid === g.id ? invite : null} onRequestInvite={requestInvite} onSetInviteCode={setInviteCode}
                pols={pols} onSetAgentPolicy={setAgentPolicy}
                onSetupBin={downloadSetupBin} onScan={(_g: McGroup, r: string) => scanAmt(r)} onImport={(g: McGroup, d: any) => importAmt(g, d)} />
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
            <p class="text-[13px] text-ink-dim">{confirmDel.devices > 0 ? <span class="text-bad font-medium">{confirmDel.devices} device(s) are assigned to this group. Deleting it removes those device records; connected agents will re-register themselves, but any history and shares on them are lost. </span> : null}This cannot be undone.</p>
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

const CONSENT_ITEMS: [number, string][] = [
  [1, 'Notify on connect'], [2, 'Notify on disconnect'],
  [8, 'Prompt: desktop'], [16, 'Prompt: terminal'], [32, 'Prompt: files'], [64, 'Privacy bar'],
]
function ConsentEditor({ g, onSave }: { g: McGroup; onSave: (c: number, f: number, e: number) => void }) {
  const [open, setOpen] = useState(false)
  const [bits, setBits] = useState(g.consent ?? 0)
  const [flags, setFlags] = useState(g.flags ?? 0)
  const [expire, setExpire] = useState(g.expireDevs ?? 0)
  const summary = bits === 0 ? 'None (server defaults apply)' : CONSENT_ITEMS.filter(([b]) => (bits & b) !== 0).map(([, l]) => l).join(', ')
  return (
    <div class="mt-2 rounded-md border border-line bg-raised/30 overflow-hidden">
      <button onClick={() => setOpen(o => !o)} class="w-full h-8 px-3 flex items-center gap-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <ChevronRight size={13} class={open ? 'rotate-90 transition-transform' : 'transition-transform'} /> Consent & policies
        {!open && <span class="ml-2 text-[11px] font-normal text-ink-dim truncate">{summary}</span>}
      </button>
      {open && (
        <div class="px-3 pb-3 grid gap-2">
          <div class="grid grid-cols-2 gap-x-6 gap-y-1.5 items-center">
            {CONSENT_ITEMS.map(([b, l]) => (
              <label class="text-[12px] flex items-center gap-1.5">
                <input type="checkbox" checked={(bits & b) !== 0} onChange={(e: any) => setBits(p => e.target.checked ? (p | b) : (p & ~b))} />{l}
              </label>
            ))}
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-1 items-center text-[12px]">
            <label class="flex items-center gap-1.5">
              <input type="checkbox" checked={(flags & 4) !== 0} onChange={(e: any) => setFlags(p => e.target.checked ? (p | 4) : (p & ~4))} />Record interactive sessions
            </label>
            <label class="flex items-center gap-1.5">Expire offline devices after
              <input type="number" min={0} max={2000} value={expire} onInput={(e: any) => setExpire(parseInt(e.target.value) || 0)}
                class="h-6 w-16 px-1.5 rounded-md bg-raised border border-line text-[12px] w-16" />days
            </label>
            <button onClick={() => { onSave(bits, flags, expire); setOpen(false) }} class="ml-auto h-6 px-2.5 rounded-md bg-accent text-white text-[12px]">Save</button>
          </div>
        </div>
      )}
    </div>
  )
}

function AmtTools({ onSetupBin, onScan, onImport }: { onSetupBin: (a: { oldmebxpass: string; newmebxpass: string; baremetal?: boolean }) => void; onScan: (r: string) => void; onImport: (d: any) => void }) {
  const [open, setOpen] = useState(false)
  const [oldpw, setOldpw] = useState('admin')
  const [newpw, setNewpw] = useState('')
  const [bare, setBare] = useState(false)
  const [range, setRange] = useState('')
  return (
    <div class="mt-2 rounded-md border border-line bg-raised/30 overflow-hidden">
      <button onClick={() => setOpen(o => !o)} class="w-full h-8 px-3 flex items-center gap-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <ChevronRight size={13} class={open ? 'rotate-90 transition-transform' : 'transition-transform'} /> Advanced AMT tools
        {!open && <span class="ml-2 text-[11px] font-normal text-ink-dim">setup.bin · wired scan · DSM import</span>}
      </button>
      {open && (
        <div class="px-3 pb-3 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px]">
          <div class="flex flex-wrap items-center gap-2">
            <input value={oldpw} onInput={(e: any) => setOldpw(e.target.value)} placeholder="Current MEBx password" class="h-6 px-2 rounded-md bg-raised border border-line w-40" />
            <input value={newpw} onInput={(e: any) => setNewpw(e.target.value)} placeholder="New MEBx password (8–16)" class="h-6 px-2 rounded-md bg-raised border border-line w-40" />
            <label class="flex items-center gap-1"><input type="checkbox" checked={bare} onChange={(e: any) => setBare(e.target.checked)} />bare-metal</label>
            <button disabled={newpw.length < 8 || newpw.length > 16} onClick={() => onSetupBin({ oldmebxpass: oldpw, newmebxpass: newpw, baremetal: bare || undefined })}
              class="h-6 px-2.5 rounded-md bg-accent text-white disabled:opacity-40">Download setup.bin</button>
          </div>
          <div class="flex items-center gap-2 text-[12px]">
            <input value={range} onInput={(e: any) => setRange(e.target.value)} placeholder="192.168.1.1-192.168.1.254" class="h-6 px-2 rounded-md bg-raised border border-line w-52 font-mono" />
            <button disabled={!range.trim()} onClick={() => onScan(range.trim())} class="h-6 px-2.5 rounded-md border border-line hover:bg-hover disabled:opacity-40">Scan wired AMT</button>
          </div>
          <label class="text-[12px] flex items-center gap-2">Import Intel DSM export (JSON):
            <input type="file" accept=".json" onChange={(e: any) => {
              const f = e.target.files && e.target.files[0]; if (!f) return
              const r = new FileReader()
              r.onload = () => { try { onImport(JSON.parse(String(r.result))) } catch { /* bad file — silent */ } }
              r.readAsText(f)
            }} class="text-[12px]" />
          </label>
        </div>
      )}
    </div>
  )
}

function BoundAgents({ g }: { g: McGroup }) {
  const [open, setOpen] = useState(false)
  const [scripts, setScripts] = useState(false)
  const tail = g.id.split('/')[2]
  const msh = '/meshsettings?id=' + tail
  const sv = location.origin
  const win: [string, number][] = [['Windows 64-bit', 4], ['Windows 32-bit', 3], ['Windows ARM64', 43]]
  const nix: [string, number, string][] = [
    ['Linux x64', 6, 'sudo ./meshinstall.sh <server-url> ' + tail + '  ·  uninstall: sudo ./meshinstall.sh -x'],
    ['Linux ARM64', 26, 'sudo ./meshinstall.sh <server-url> ' + tail + '  ·  uninstall: sudo ./meshinstall.sh -x'],
    ['macOS', 10005, './meshagent -fullinstall (binary + meshagent.msh in one folder)  ·  uninstall: ./meshagent -fulluninstall'],
  ]
  const a = 'text-[12px] text-ink-soft hover:text-accent-hi underline underline-offset-2 decoration-line'
  const row = 'flex flex-wrap items-center gap-x-3 gap-y-1'
  return (
    <div class="mt-2 rounded-md border border-line bg-raised/30 overflow-hidden">
      <button onClick={() => setOpen(o => !o)} class="w-full h-8 px-3 flex items-center gap-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <ChevronRight size={13} class={open ? 'rotate-90 transition-transform' : 'transition-transform'} /> Agent downloads
        {!open && <span class="ml-2 text-[11px] font-normal text-ink-dim">Agent files for “{g.name}”</span>}
      </button>
      {open && (
        <div class="px-3 pb-3 grid gap-1.5 text-[12px]">
          {win.map(([l, id]) => (
            <div class={row}><span class="w-28 text-ink-dim">{l}</span>
              <a class={a} href={'/meshagents?id=' + id + '&meshid=' + tail}>installer .exe (binding embedded)</a></div>
          ))}
          <div class={row}><span class="w-28 text-ink-dim">Linux / macOS</span>
            {nix.map(([l, id]) => <a key={l} class={a} href={'/meshagents?id=' + id} title={l + ' agent binary'}>{l} binary</a>)}
            <a class={a} href={msh}>meshagent.msh</a>
            <button class={a + ' hover:decoration-accent'} onClick={() => setScripts(true)} title="Install & uninstall commands for Linux and macOS">install / uninstall scripts…</button>
          </div>
          {scripts && (
            <div class="fixed inset-0 z-40 bg-black/40 flex items-center justify-center" onClick={() => setScripts(false)}>
              <div class="rounded-card border border-line bg-surface p-5 w-[34rem] max-w-[92vw] grid gap-3" onClick={(e) => e.stopPropagation()}>
                <div class="text-[14px] font-semibold">Agent install & uninstall — Linux / macOS</div>
                <div class="text-[11px] text-ink-dim -mt-1">Group “{g.name}” — run on the target device; scripts auto-detect the OS/arch.</div>
                <div class="grid gap-1">
                  <div class="text-[11px] uppercase tracking-wide text-ink-dim">Linux — install</div>
                  <pre class="rounded-md bg-raised border border-line p-2 text-[11px] font-mono whitespace-pre-wrap break-all">curl -skL {sv}/meshagents?script=1 -o meshinstall.sh
sudo bash meshinstall.sh {sv} {tail}</pre>
                  <div class="text-[11px] uppercase tracking-wide text-ink-dim pt-1">Linux — uninstall</div>
                  <pre class="rounded-md bg-raised border border-line p-2 text-[11px] font-mono whitespace-pre-wrap break-all">sudo bash meshinstall.sh uninstall {sv} {tail}</pre>
                  <div class="text-[11px] uppercase tracking-wide text-ink-dim pt-1">macOS — install</div>
                  <pre class="rounded-md bg-raised border border-line p-2 text-[11px] font-mono whitespace-pre-wrap break-all">Download the macOS binary ({`'binary'}`} + meshagent.msh) into one folder, then:
./meshagent -fullinstall</pre>
                  <div class="text-[11px] uppercase tracking-wide text-ink-dim pt-1">macOS — uninstall</div>
                  <pre class="rounded-md bg-raised border border-line p-2 text-[11px] font-mono whitespace-pre-wrap break-all">./meshagent -fulluninstall</pre>
                </div>
                <p class="text-[11px] text-ink-dim leading-relaxed border-t border-line/50 pt-2">To re-bind an already-installed agent, replace the .msh named after its binary and restart — the agent imports it and re-pairs on startup.</p>
                <div class="flex justify-end"><button onClick={() => setScripts(false)} class="h-7 px-3 rounded-md border border-line text-[12px] hover:bg-hover">Close</button></div>
              </div>
            </div>
          )}
<p class="text-[11px] text-ink-dim pt-1 leading-relaxed">To re-bind an already-installed agent, replace the .msh named after its binary and restart — the agent imports it and re-pairs on startup.</p>
        </div>
      )}
    </div>
  )
}

function AmtEditor({ g, onSave }: { g: McGroup; onSave: (pol: any) => void }) {
  const cur = g.amt
  const [type, setType] = useState(cur?.type ?? 0)
  const [wifisync, setWifisync] = useState(cur?.wifisync ?? 1)
  const [wifs, setWifs] = useState<any[]>((cur?.wifiprofiles ?? []) as any[])
  const [fixedOn, setFixedOn] = useState(false)
  const [fixed, setFixed] = useState('')
  const [badpass, setBadpass] = useState(cur?.badpass ?? 0)
  const [ccm, setCcm] = useState(cur?.ccm ?? 0)
  const [cira, setCira] = useState(cur?.cirasetup ?? 2)
  const creds = type === 2 || type === 3
  const sel = 'h-7 px-2 rounded-md bg-raised border border-line text-[12px] text-ink'
  const [open, setOpen] = useState(false)
  return (
    <div class="mt-2 rounded-md border border-line bg-raised/30 overflow-hidden">
      <button onClick={() => setOpen(o => !o)} class="w-full h-8 px-3 flex items-center gap-2 text-[12px] font-medium text-ink hover:bg-raised/40">
        <ChevronRight size={13} class={open ? 'rotate-90 transition-transform' : 'transition-transform'} /> Intel AMT policy
        {cur?.type ? <span class="ml-2 text-[11px] font-normal text-ink-dim truncate">{`current: ${AMT_TYPES[cur.type] ?? cur.type}${cur.password != null ? ' (password stored)' : ''}`}</span> : null}
      </button>
      {open && (
      <div class="px-3 pb-3 grid gap-1.5">
      <div class="flex flex-wrap items-center gap-2 text-[12px]">
        <select class={sel} value={type} onInput={(e: any) => setType(Number((e.target as HTMLSelectElement).value))}>
          {AMT_TYPES.map((l, i) => <option value={i}>{l}</option>)}
        </select>
        {creds && <>
          <select class={sel} value={fixedOn ? 'fixed' : 'gen'} onInput={(e: any) => setFixedOn((e.target as HTMLSelectElement).value === 'fixed')}>
            <option value="gen">Generate / keep password</option>
            <option value="fixed">Fixed password…</option>
          </select>
          {fixedOn && <input type="password" class={sel + ' w-36'} value={fixed} placeholder="8-32 chars" onInput={(e: any) => setFixed((e.target as HTMLInputElement).value)} />}
          <select class={sel} value={badpass} onInput={(e: any) => setBadpass(Number((e.target as HTMLSelectElement).value))}>
            <option value={0}>Unknown password: do nothing</option>
            <option value={1}>Unknown password: set new</option>
          </select>
          {type === 3 && <select class={sel} value={ccm} onInput={(e: any) => setCcm(Number((e.target as HTMLSelectElement).value))}>
            <option value={0}>CCM: keep if setup</option>
            <option value={1}>CCM: deactivate if setup</option>
            <option value={2}>CCM: activate if ACM fails</option>
          </select>}
          <select class={sel} value={cira} onInput={(e: any) => setCira(Number((e.target as HTMLSelectElement).value))}>
            <option value={0}>CIRA: do nothing</option>
            <option value={1}>CIRA: don't connect</option>
            <option value={2}>CIRA: connect to server</option>
          </select>
        </>}
        <button disabled={creds && fixedOn && fixed.length < 8} onClick={() => {
          const pol: any = { type }
          if (creds) { pol.badpass = badpass; pol.cirasetup = cira; if (type === 3) pol.ccm = ccm; if (fixedOn) pol.password = fixed; pol.wifisync = wifisync; pol.wifiprofiles = wifs.filter((w: any) => w.ssid).map((w: any) => ({ ...w, name: w.name || w.ssid, encryption: w.authentication === 4 ? 3 : 4, type: 3 })) }
          onSave(pol)
        }} class="h-7 px-2.5 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium">Save policy</button>
      </div>
      {creds && <div class="mt-1.5 rounded-md border border-line/60 bg-raised/20 p-2 grid gap-1.5">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim">Wi-Fi &amp; AMT wireless</div>
        <label class="text-[12px] flex items-center gap-1.5">Host Wi-Fi profiles:
          <select class={sel} value={wifisync} onInput={(e: any) => setWifisync(Number((e.target as HTMLSelectElement).value))}>
            <option value={0}>Off</option><option value={1}>OS sync (LMS)</option><option value={2}>Agent relay (no LMS)</option>
          </select></label>
        <div class="text-[11px] text-ink-dim">Profiles pushed directly to AMT (independent of the OS, active in S0/Sx):</div>
        {wifs.map((w: any, i: number) => (
          <div key={i} class="flex flex-wrap items-center gap-2">
            <input class={sel + ' w-28'} placeholder="Name" value={w.name ?? ''} onInput={(e: any) => setWifs(p => p.map((x, j) => j === i ? { ...x, name: (e.target as HTMLInputElement).value } : x))} />
            <input class={sel + ' w-28'} placeholder="SSID" value={w.ssid ?? ''} onInput={(e: any) => setWifs(p => p.map((x, j) => j === i ? { ...x, ssid: (e.target as HTMLInputElement).value } : x))} />
            <select class={sel} value={w.authentication ?? 6} onInput={(e: any) => { const v = Number((e.target as HTMLSelectElement).value); setWifs(p => p.map((x, j) => j === i ? { ...x, authentication: v } : x)) }}>
              <option value={6}>WPA2-Personal</option><option value={4}>WPA-Personal</option>
            </select>
            <input type="password" class={sel + ' w-36'} placeholder={w.password == null ? 'key (8-63 chars)' : 'key stored — blank keeps it'} value={w.password === 1 ? '' : (w.password ?? '')} onInput={(e: any) => setWifs(p => p.map((x, j) => j === i ? { ...x, password: (e.target as HTMLInputElement).value } : x))} />
            <button class="p-1 text-ink-dim hover:text-bad" title="Remove profile" onClick={() => setWifs(p => p.filter((_, j) => j !== i))}><X size={13} /></button>
          </div>
        ))}
        <button onClick={() => setWifs(p => [...p, { authentication: 6, encryption: 4 }])} class="self-start h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px] flex items-center gap-1"><Plus size={12} />Add Wi-Fi profile</button>
        </div>
      }
      <div class="text-[11px] text-ink-dim">Windows agents apply this automatically: the agent tunnels its local Intel AMT to the server, which programs the CIRA profile (new CCM machines self-activate; see meshagent.js sendUpdatedIntelAmtPolicy).</div>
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
            <div class="pt-2 border-t border-line/40" onClick={(e: any) => e.stopPropagation()}>
              <AmtEditor g={g} onSave={(pol: any) => p.onAmtPolicy(g, pol)} />
              <ConsentEditor g={g} onSave={(c: number, f: number, e: number) => p.onConsent(g, c, f, e)} />
              <InviteBox g={g} invite={p.invite} onRequest={() => p.onRequestInvite(g)} onSetCode={(c: string | null) => p.onSetInviteCode(g, c)} />
              <AgentPolicyRow g={g} pols={p.pols} onSet={(pid: string | null) => p.onSetAgentPolicy(g, pid)} />
              <AmtTools onSetupBin={p.onSetupBin} onScan={(r: string) => p.onScan(g, r)} onImport={(d: any) => p.onImport(g, d)} />
              <BoundAgents g={g} />
            </div>
          </div>
        </td></tr>
      )}
    </>
  )
}

function InviteBox(p: { g: McGroup, invite: any, onRequest: () => void, onSetCode: (c: string | null) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div class="mt-2 rounded-md border border-line bg-raised/30 overflow-hidden">
      <button onClick={() => { setOpen(o => !o); if (!open) p.onRequest() }} class="w-full h-8 px-3 flex items-center gap-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <ChevronRight size={13} class={open ? 'rotate-90 transition-transform' : 'transition-transform'} /> Agent invitation
      </button>
      {open && (
        <div class="px-3 pb-3 grid gap-2 text-[12px]">
          {p.invite == null && <span class="text-ink-dim">Loading…</span>}
          {p.invite?.error === 'invitecodes-disabled' && <span class="text-warn">Invitation codes are disabled for this domain — set <code class="font-mono">agentInviteCodes: true</code> on the domain in config.json (restart required).</span>}
          {p.invite?.error === 'no-invite-code' && (
            <span class="text-ink-dim">No invite code yet. <button class="h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={() => p.onSetCode(String(Math.floor(100000 + Math.random() * 900000)))}>Generate code</button></span>
          )}
          {p.invite?.url && (
            <div class="grid gap-1.5">
              <label class="text-ink-dim">Invitation link (valid ~60 s, this group only)</label>
              <div class="flex gap-1.5 items-center">
                <input readonly value={p.invite.url} onFocus={(e: any) => e.target.select()} class="flex-1 h-7 px-2 rounded-md bg-raised border border-line font-mono text-[11px]" />
                <button class="h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={() => { navigator.clipboard?.writeText(p.invite.url) }}>Copy</button>
                <button class="h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={p.onRequest}>New link</button>
              </div>
              <label class="text-ink-dim mt-1">Static code (enter at <span class="font-mono">/invite</span> to download the agent): <span class="font-mono text-ink">{p.invite.code}</span></label>
              <div class="flex gap-1.5">
                <button class="h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={() => p.onSetCode(String(Math.floor(100000 + Math.random() * 900000)))}>Regenerate code</button>
                <button class="h-6 px-2 rounded-md border border-line hover:bg-hover text-[12px]" onClick={() => p.onSetCode(null)}>Clear codes</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function AgentPolicyRow(p: { g: McGroup, pols: { _id: string, name: string }[], onSet: (pid: string | null) => void }) {
  return (
    <div class="mt-2 flex items-center gap-2 text-[12px] px-1">
      <span class="text-ink-dim">Agent policy</span>
      <select class="h-6 px-1.5 rounded-md bg-raised border border-line text-[12px]" value={(p.g as any).agentPolicyId ?? ''}
        onInput={(e: any) => p.onSet(e.target.value === '' ? null : e.target.value)}>
        <option value="">None (default install flags)</option>
        {p.pols.map(pl => <option value={pl._id}>{pl.name}</option>)}
      </select>
      {(p.g as any).agentPolicy != null && <span class="text-ink-dim">— applied: flags <span class="font-mono">{(p.g as any).agentPolicy.installflags ?? 0}</span></span>}
    </div>
  )
}
