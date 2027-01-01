// AmtConsole — MeshCommander-style Intel AMT console (P0 spike).
// Left sidebar menu per Lawrence's plan; System Status replicates the legacy
// commander row-for-row; Remote Desktop streams KVM over the existing
// server-side webrelay.ashx?p=2 CIRA redirection relay.
import { useEffect, useRef, useState } from 'preact/hooks'
import { askConfirm } from './confirm'
import { FloatingWindow } from './FloatingWindow'
import { ShieldCheck, OctagonX, Cpu, HardDrive, SlidersHorizontal } from 'lucide-preact'

type Pane = 'status' | 'kvm' | 'sol'  | 'hw' | 'evlog' | 'audit' | 'net' | 'presence' | 'users' | 'subs' | 'alarms' | 'wsman'

const MENU: [Pane, string][] = [
  ['status', 'System Status'],
  ['kvm', 'Remote Desktop'],
  ['sol', 'Serial over LAN'],
    ['hw', 'Hardware Information'],
  ['evlog', 'Event Log'],
  ['audit', 'Audit Log'],
  ['net', 'Network / Internet / Security'],
  ['presence', 'Agent Presence'],
  ['users', 'User Accounts'],
  ['subs', 'Subscriptions'],
  ['alarms', 'Wake Alarms'],
  ['wsman', 'WSMAN Browser'],
]

// wsman classes behind the legacy System Status tab (commander PullSystemStatus)
const STATUS_CLASSES = ['AMT_GeneralSettings', 'AMT_SetupAndConfigurationService', 'AMT_RedirectionService', 'IPS_KVMRedirectionSettingData', 'IPS_OptInService', 'IPS_ScreenConfigurationService']
const STATUS_ENUMS = ['CIM_ServiceAvailableToElement', 'CIM_ElementSettingData', 'AMT_SystemPowerScheme', 'CIM_KVMRedirectionSAP']
const PANE_ENUMS: Record<string, string[]> = {
  hw: ['CIM_BIOSElement', 'CIM_Processor', 'CIM_PhysicalMemory', 'CIM_MediaAccessDevice', 'CIM_Card', 'CIM_Chip', 'CIM_SoftwareIdentity', 'Win32_ComputerSystemProduct', 'AMT_ComputerSystemPackage'],
  users: ['CIM_Account', 'CIM_AccountOnSystem', 'CIM_AccountManagementService'],
  subs: ['AMT_EventSubscriber', 'AMT_SNMPEventSubscriber', 'CIM_AbstractIndicationSubscription'],
  presence: ['AMT_AgentPresenceService', 'AMT_AgentPresenceWatchdog', 'AMT_AgentPresenceInterfacePolicy', 'AMT_ManagementPresenceRemoteSAP'],
  alarms: ['AMT_AlarmClockService', 'IPS_AlarmClockOccurrence'],
  net: ['AMT_EthernetPortSettings', 'AMT_RemoteAccessService', 'AMT_TLSSettingData', 'AMT_PublicKeyCertificate', 'CIM_IEEE8021xSettings', 'IPS_IPv6PortSettings'],
}

interface Props { client: any; nodeid: string; conn?: number; amtflags?: number; toast?: (m: string) => void; onClose: () => void 
  devname?: string}

export function AmtConsole (props: Props) {
  const [pane, setPane] = useState<Pane>('status')
  const [rows, setRows] = useState<[string, string][] | null>(null)
  // T-m: keep the raw batch for the Remote Desktop settings dialog + dialog/save state
  const statusRaw = useRef<any>(null)
  const [encTick, setEncTick] = useState(0)
  const [rdSet, setRdSet] = useState<any | null>(null)
  const [rdSave, setRdSave] = useState(0) // 0 idle, 1 saving, 2 ok, 3 fail
  const [cfg, setCfg] = useState<any | null>(null)
  const [cfgSave, setCfgSave] = useState(0)
  const [wErr, setWErr] = useState('')
  function openCfg (row: string) {
    if (row === 'Remote Desktop') return openRdSettings()
    const v = statusRaw.current
    if (v == null) return
    let form: any = {}
    if (row === 'Name & Domain') {
      const gs = resp(v, 'AMT_GeneralSettings') ?? {}
      form = { host: typeof gs.HostName === 'string' ? gs.HostName : '', domain: typeof gs.DnsSuffixOfDomainName === 'string' ? gs.DnsSuffixOfDomainName : '' }
    } else if (row === 'Active Features') {
      const rdr = resp(v, 'AMT_RedirectionService') ?? {}
      const ksap = resp(v, 'CIM_KVMRedirectionSAP')
      form = { listener: rdr.ListenerEnabled === 1 || rdr.ListenerEnabled === true,
               kvm: ksap != null && (ksap.EnabledState === 6 || ksap.EnabledState === 2),
               orig: { listener: rdr.ListenerEnabled === 1 || rdr.ListenerEnabled === true, kvm: ksap != null && (ksap.EnabledState === 6 || ksap.EnabledState === 2) } }
    } else if (row === 'Power Policy') {
      const list = Array.isArray(v?.AMT_SystemPowerScheme?.responses) ? v.AMT_SystemPowerScheme.responses : []
      form = { schemes: list, cur: (list.find((s: any) => s?.IsCurrent === 1) ?? list[0])?.InstanceID ?? '' }
    } else if (row === 'Date & Time') {
      form = {}
    }
    setCfgSave(0); setCfg({ row, form })
  }
  function invoke (cls: string, method: string, args: any[], done?: (st: number) => void) {
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanMethod' || m.cls !== cls) return
      off(); if (m.status !== 200) setWErr((m.status == null && m.error != null ? m.error : (m.stage === 'extract' ? 'local extract, not ME: ' : 'ME status ') + m.status + (m.stage ? ' @' + m.stage : '') + (m.keys ? ' keys=' + m.keys : ''))); done != null ? done(m.status ?? 400) : setCfgSave(m.status === 200 ? 2 : 3)
    })
    setTimeout(() => { off(); if (done == null) setCfgSave(s => (s === 1 ? 3 : s)) }, 15000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanMethod', class: cls, method, args })
  }
  function saveCfg () {
    if (cfg == null || cfgSave === 1) return
    setCfgSave(1)
    const { row, form } = cfg
    if (row === 'Name & Domain') {
      const off = client.on('amt', (m: any) => { if (m.nodeid !== props.nodeid || m.command !== 'wsmanSet') return; off(); if (m.status !== 200) setWErr((m.status == null && m.error != null ? m.error : (m.stage === 'extract' ? 'local extract, not ME: ' : 'ME status ') + m.status + (m.stage ? ' @' + m.stage : '') + (m.keys ? ' keys=' + m.keys : ''))); setCfgSave(m.status === 200 ? 2 : 3); if (m.status === 200) setTimeout(() => { setCfg(null); loadStatus() }, 500) })
      setTimeout(() => { off(); setCfgSave(s => (s === 1 ? 3 : s)) }, 15000)
      client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanSet', class: 'AMT_GeneralSettings', settings: { HostName: String(form.host || ''), DnsSuffixOfDomainName: String(form.domain || '') } })
    } else if (row === 'Active Features') {
      let pending = 0, failed = false
      const fin = (st: number) => { pending--; if (st !== 200) failed = true; if (pending <= 0) { setCfgSave(failed ? 3 : 2); if (!failed) setTimeout(() => { setCfg(null); loadStatus() }, 500) } }
      if (form.listener !== form.orig.listener) { pending++; invoke('AMT_RedirectionService', 'RequestStateChange', [form.listener ? 2 : 32768], fin) }
      if (form.kvm !== form.orig.kvm) { pending++; invoke('CIM_KVMRedirectionSAP', 'RequestStateChange', [form.kvm ? 2 : 32768], fin) }
      if (pending === 0) { setCfgSave(2); setTimeout(() => setCfg(null), 400) }
    } else if (row === 'Power Policy') {
      invoke('AMT_SystemPowerScheme', 'SetPowerScheme', [String(form.cur)], (st) => { setCfgSave(st === 200 ? 2 : 3); if (st === 200) setTimeout(() => { setCfg(null); loadStatus() }, 500) })
    } else if (row === 'Date & Time') {
      const t = Math.floor(Date.now() / 1000)
      invoke('AMT_TimeSynchronizationService', 'SetHighAccuracyTimeSynch', [0, t, t], (st) => { setCfgSave(st === 200 ? 2 : 3); if (st === 200) setTimeout(() => { setCfg(null); loadStatus() }, 500) })
    }
  }

  function openRdSettings() {
    const kvm = resp(statusRaw.current, 'IPS_KVMRedirectionSettingData')
    if (kvm == null) return
    setRdSave(0)
    setRdSet({
      DefaultScreen: typeof kvm.DefaultScreen === 'number' ? kvm.DefaultScreen : 0,
      SessionTimeout: typeof kvm.SessionTimeout === 'number' ? kvm.SessionTimeout : 3,
      OptInPolicy: kvm.OptInPolicy === true || kvm.OptInPolicy === 1,
      OptInPolicyTimeout: typeof kvm.OptInPolicyTimeout === 'number' ? kvm.OptInPolicyTimeout : 300,
      Is5900PortEnabled: kvm.Is5900PortEnabled === true || kvm.Is5900PortEnabled === 1,
      ScreenBlanking: kvm.ScreenBlanking === true || kvm.ScreenBlanking === 1
    })
  }
  function saveRdSettings() {
    if (rdSet == null || rdSave === 1) return
    setRdSave(1)
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanPutKvm') return
      off()
      setRdSave(m.status === 200 ? 2 : 3); if (m.status !== 200) setWErr((m.status == null && m.error != null ? m.error : (m.stage === 'extract' ? 'local extract, not ME: ' : 'ME status ') + m.status + (m.stage ? ' @' + m.stage : '') + (m.keys ? ' keys=' + m.keys : '')))
      if (m.status === 200) { setTimeout(() => { setRdSet(null); loadStatus() }, 600) }
    })
    setTimeout(() => { off(); setRdSave(s => (s === 1 ? 3 : s)) }, 15000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanPutKvm', settings: rdSet })
  }
  const [err, setErr] = useState<string | null>(null)
  const [kvmPhase, setKvmPhase] = useState<'idle' | 'connecting' | 'live'>('idle')
  const kvmPhaseRef = useRef<'idle' | 'connecting' | 'live'>('idle')
  const kvmIntentRef = useRef(false)
  const hbTimer = useRef<any>(null)
  const lastRx = useRef(0) // true between a Connect click and the session's terminal close; cleared by user-initiated stopStream
  const [kvmStatus, setKvmStatus] = useState<{ msg: string; bad: boolean } | null>(null)
  const [kvmPowerSel, setKvmPowerSel] = useState(10)
  // AMT KVM image encoding — commander's canonical encflags bitmask (NOT the classic
  // UI's dead desktopsettings.encoding scheme): bit0 = advertise ZRLE(16) in SetEncodings
  // (the module's useRLE), bit1 = 16bpp RGB565 vs 8bpp RGB332 (bpp). Negotiated ONLY at
  // the RFB handshake, so a change on a live session bounces it (legacy parity).
  const [kvmEnc, setKvmEnc] = useState<number>(() => { try { const v = parseInt(localStorage.getItem('_spaAmtKvmEnc') || '3', 10); return (v >= 0 && v <= 31) ? v : 3 } catch (e) { return 3 } })
  const kvmEncRef = useRef(kvmEnc)
  const kvmEncBounceRef = useRef<any>(null)
  // Phase 2: decimation (inband KVM-ext cmd2): 0 = don't set (firmware default), 1 = disable, 2 = auto, 3 = enable
  const [kvmDec, setKvmDec] = useState<number>(() => { try { const v = parseInt(localStorage.getItem('_spaAmtKvmDec') || '0', 10); return (v >= 0 && v <= 3) ? v : 0 } catch (e) { return 0 } })
  const kvmDecRef = useRef(kvmDec)
  const deskRef = useRef<HTMLDivElement | null>(null)
  const deskHostRef = useRef<HTMLDivElement | null>(null)
  const solRef = useRef<HTMLDivElement | null>(null)
  const solTermRef = useRef<any>(null)
  const solRedirRef = useRef<any>(null)
  const [solPhase, setSolPhaseState] = useState<'idle' | 'connecting' | 'live'>('idle')
  const storWsRef = useRef<any>(null)
  const [storState, setStorState] = useState<'closed' | 'open' | 'mounted'>('closed')
  const [storMenu, setStorMenu] = useState(false)
  const [encMenu, setEncMenu] = useState(false)
  const [storImages, setStorImages] = useState<{ cdrom: string[], floppy: string[] } | null>(null)
  const [storNote, setStorNote] = useState<string>('')
  const meRef = useRef<string>('')
  const solPhaseRef = useRef<'idle' | 'connecting' | 'live'>('idle')
  const redirRef = useRef<any>(null)
  const deskModRef = useRef<any>(null)
  const seq = useRef(0)
  const paneRef = useRef<Pane>('status')
  paneRef.current = pane

  // Redirection storage (server-side IDE-R): the browser talks to webider.ashx, which
  // speaks AMT's media-redirection protocol over the agent's CIRA channel. Images live
  // in the user's server file folder (meshcentral-files/domain*/user-*/); the server's
  // 'dialog' payload carries a select list of them (option values are URI-encoded names).
  const storSelRef = useRef<HTMLDivElement | null>(null)
  function storWsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/webider.ashx?host=' + props.nodeid + '&port=16994&tls=0&serverauth=1' }
  function openStor() {
    // T-t hardening: never early-return on a lingering socket. A half-dead previous
    // attempt (onclose never fired, e.g. auth-rejected upgrade) would otherwise wedge
    // the dialog in 'pre-connect' forever - the snapback Lawrence saw. Reclaim it.
    if (storWsRef.current != null) { try { storWsRef.current.onclose = null; storWsRef.current.close() } catch { } storWsRef.current = null }
    setStorNote(''); setStorImages(null)
    try {
      const ws = new WebSocket(storWsUrl())
      storWsRef.current = ws
      let gotFrame = false
      ws.onopen = () => { setStorState('open'); ws.send(JSON.stringify({ action: 'start' })) }
      ws.onmessage = (ev: any) => {
        gotFrame = true
        let m: any = null; try { m = JSON.parse(String(ev.data)) } catch { return }
        if (m.action === 'dialog') {
          // String-level extraction (no DOM sink: the html comes off the socket, and we
          // only ever need the option value lists). Server builds:
          //   <select id=xxCdromImagesSelect><option value='enc-name'>...
          const html = String((m.args && m.args.html) || '')
          const grab = (id: string) => {
            const sec = html.split('id=' + id)[1] || ''
            const opts: string[] = []; let x
            const re = /<option value='([^']*)'/g
            while ((x = re.exec(sec.slice(0, (sec.indexOf('</select>') >= 0 ? sec.indexOf('</select>') : 4000))))) if (x[1] !== '') opts.push(x[1])
            return opts
          }
          const cdrom = grab('xxCdromImagesSelect'), floppy = grab('xxFloppyImagesSelect')
          if (cdrom.length === 0 && floppy.length === 0) setStorNote(html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120))
          setStorImages({ cdrom, floppy })
        }
        if (m.action === 'state') { setStorState(Number(m.state) > 0 ? 'mounted' : 'open') }
        if (m.action === 'error') { setStorNote('IDER error code ' + m.code); setStorState('open') }
      }
      ws.onclose = (ev: any) => {
        if ((ws as any).__ping != null) { clearInterval((ws as any).__ping); (ws as any).__ping = null }
        if (storWsRef.current === ws) storWsRef.current = null
        // A 1006 that delivered ZERO frames means the server killed the socket before the
        // IDER session ever started: expired login or a zombie session slot (see fork-notes
        // t-t diagnosis). Say so - silent snapback with no clue was the actual field bug.
        if (!gotFrame && (ev == null || ev.code === 1006)) { setStorNote('IDER refused before hello - session likely stale: reload the page (re-login) and retry.'); setStorState('open'); return }
        setStorState('closed')
      }
      ws.onerror = () => { setStorNote('WebIDER socket failed') }
      // Keepalive: the handler answers {action:'ping'} -> keeps proxies/ME from idling the tunnel
      (ws as any).__ping = setInterval(() => { try { if (ws.readyState === 1) ws.send(JSON.stringify({ action: 'ping' })) } catch { } }, 30000)
    } catch (e) { setStorNote('WebIDER unavailable: ' + String(e)) }
  }
  function closeStor() { try { storWsRef.current && storWsRef.current.close() } catch { } storWsRef.current = null; setStorState('closed') }
  function storMount() {
    const ws = storWsRef.current, host = storSelRef.current
    if (ws == null || host == null) return
    const cd = host.querySelector('[data-stor=cd]') as any, fl = host.querySelector('[data-stor=fl]') as any, st = host.querySelector('[data-stor=st]') as any
    // NB: both path keys must always be present as strings - amt-ider.js coerces an
    // omitted key to the literal 'undefined' (upstream else-branch bug) and then fails
    // existsSync on it. Empty string is the 'not used' value the server expects.
    const args: any = { ider: 1, iderStart: st ? Number(st.value) : 0, floppyPath: (fl && fl.value) || '', cdromPath: (cd && cd.value) || '' }
    if (!args.floppyPath && !args.cdromPath) { setStorNote('Pick a CD-ROM or floppy image first'); return }
    // CCM devices gate media redirection behind user consent: fire the same optin KVM
    // uses (code appears on the TARGET display, type it there), then start the session.
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', op: 'start' })
    ws.send(JSON.stringify({ action: 'dialogResponse', args }))
    setStorNote('If the target shows a consent code, type it on the target — the mount activates once consent lands.')
  }
  function storUpload(files: FileList | null) {
    if (files == null || files.length === 0) return
    const fd = new FormData()
    fd.append('link', meRef.current || 'user//')
    for (const f of Array.from(files)) fd.append('files', f, f.name)
    setStorNote('Uploading ' + files.length + ' image(s)...')
    fetch('/uploadfile.ashx', { method: 'POST', body: fd, credentials: 'include' })
      .then(r => { setStorNote(r.ok ? 'Upload done - use Refresh' : 'Upload failed (' + r.status + ')') })
      .catch(() => setStorNote('Upload failed'))
  }
  const client = props.client

  useEffect(() => {
    stopStream()
    if (pane === 'status') loadStatus()
    if (pane === 'kvm' && statusRaw.current == null) loadEncCaps()
    if (pane !== 'kvm') { const h = deskHostRef.current; if (h != null) h.innerHTML = '' }
    if (pane !== 'sol' && solPhaseRef.current !== 'idle') { try { solRedirRef.current && solRedirRef.current.Stop() } catch { } solRedirRef.current = null; if (solRef.current) solRef.current.innerHTML = ''; setSolPhase('idle'); if (solPrevKeysRef.current) { document.onkeyup = solPrevKeysRef.current.ku; document.onkeydown = solPrevKeysRef.current.kd; document.onkeypress = solPrevKeysRef.current.kp; solPrevKeysRef.current = null } }
    return () => { stopStream(); try { storWsRef.current && storWsRef.current.close() } catch { } storWsRef.current = null }
  }, [pane, props.nodeid])

  function loadStatus () {
    setRows(null); setErr(null)
    const acc: any = {}
    const expect = STATUS_CLASSES.concat(STATUS_ENUMS)
    const done = () => {
      if (expect.every(k => acc[k] != null)) { off(); clearTimeout(t); statusRaw.current = acc; try { setRows(buildStatusRows(acc, { sysid: acc.__sysid, ver: acc.__ver })) } catch (e) { setErr('Status parse: ' + (e as any).message) } }
    }
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch') return
      if (m.error != null) { off(); clearTimeout(t); setErr(String(m.error)); return }
      if (m.entry != null) { acc[m.entry] = m.value; if (m.sysid != null) acc.__sysid = m.sysid; if (m.server != null) acc.__ver = m.server; done(); return }
      if (m.value != null) { for (const k in m.value) acc[k] = m.value[k]; done() }
    })
    const t = setTimeout(() => { off(); if (Object.keys(acc).length > 0) { statusRaw.current = acc; try { setRows(buildStatusRows(acc, { sysid: acc.__sysid, ver: acc.__ver })) } catch (e) { setErr('Status parse: ' + (e as any).message) } } else setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection') }, 75000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: STATUS_CLASSES, enums: STATUS_ENUMS })
  }

  // HOTFIX (Lawrence repro: straight-to-KVM flow): caps-gated encoding options
  // depended on the status pane having been visited; fetch just the KVM enums
  // on kvm mount and hydrate reactively, never blocking toolbar render.
  function loadEncCaps () {
    const acc: any = {}
    const done = () => { if (acc.IPS_KVMRedirectionSettingData == null) return; off(); clearTimeout(t); statusRaw.current = acc; setEncTick(x => x + 1) }
    const off = client != null ? client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch') return
      if (m.entry != null) { acc[m.entry] = m.value; done() }
      else if (m.value != null) { for (const k2 in m.value) acc[k2] = m.value[k2]; done() }
    }) : null
    const t = setTimeout(() => { off != null && off() }, 15000)
    client != null && client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: ['IPS_KVMRedirectionSettingData'], getonly: 1 })
  }




  // Power codes 2/5/8/10/12/14/16/302 proven against amtmanager.js actiontype comments (#108-era).
  function sendKvmPower(t: number) {
    if (!client) return
    const offMe = client.on('authResult', (m: any) => { if (typeof m.userid == 'string') meRef.current = m.userid })
  useEffect(() => () => offMe(), [])
  const off = client.on('poweraction', (m: any) => {
      if (m.responseid === 'spa-kvmpow') { props.toast && props.toast(m.result === 'fail' ? 'Power action failed' : 'Power action sent'); off() }
    })
    setTimeout(() => off(), 10000)
    client.send({ action: 'poweraction', nodeids: [props.nodeid], actiontype: t, responseid: 'spa-kvmpow' })
  }
  function kvmCtrlAltDel() {
    const d = deskModRef.current
    if (d != null && typeof d.SendCtrlAltDelMsg === 'function') { d.SendCtrlAltDelMsg(); props.toast && props.toast('Ctrl-Alt-Del sent') }
    else props.toast && props.toast('Ctrl-Alt-Del not supported by this firmware stack')
  }
  function kvmFullscreen() {
    const el = deskRef.current
    if (el == null) return
    if (document.fullscreenElement) document.exitFullscreen()
    else if (el.requestFullscreen) el.requestFullscreen()
  }

  const solPrevKeysRef = useRef<any>(null)
  // Serial over LAN — amt-terminal module (self-contained ANSI terminal) over the
  // same p=2 webrelay; protocol selection happens via the module (redir sends the
  // 'SOL ' header frame, amtmanager opens the SOL redirection channel).
  function setSolPhase(ph: 'idle' | 'connecting' | 'live') { solPhaseRef.current = ph; setSolPhaseState(ph) }
  function startSol() {
    const host = solRef.current
    if (host == null || solPhaseRef.current !== 'idle') return
    const w = window as any
    if (w.CreateAmtRedirect == null || w.CreateAmtRemoteTerminal == null) { setSolPhase('idle'); props.toast && props.toast('SOL module not loaded'); return }
    setSolPhase('connecting')
    // Wake the consent engine (same call KVM uses); on CCM the 6-digit code shows
    // on the TARGET's display and must be typed there within the optin window.
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', op: 'start' })
    const prev = { ku: document.onkeyup, kd: document.onkeydown, kp: document.onkeypress }
    solPrevKeysRef.current = prev
    const id = 'amt-sol-' + (++seq.current)
    host.innerHTML = '<div id="' + id + '" style="width:100%;height:100%;overflow:hidden;font-family:monospace;background:#000;color:#e6e6e6"></div>'
    try {
      const term = w.CreateAmtRemoteTerminal(id)
      term.Init(100, 30)
      const r = w.CreateAmtRedirect(term, '')
      term.xxStateChange = ((st: number) => {
        if (st === 3) {
          setSolPhase('live')
          document.onkeyup = (e: any) => term.TermHandleKeyUp(e)
          document.onkeydown = (e: any) => term.TermHandleKeyDown(e)
          document.onkeypress = (e: any) => term.TermHandleKeys(e)
        }
        if (st === 0 || st === -1) { stopSol(false) }
      })
      solTermRef.current = term
      solRedirRef.current = r
      r.Start(props.nodeid, 16994, '*', null, 0)
    } catch (e) { stopSol(false); props.toast && props.toast('SOL start failed: ' + String(e)) }
  }
  function stopSol(_keepKeys = true) {
    const was = solPhaseRef.current !== 'idle'
    setSolPhase('idle')
    try { solRedirRef.current && solRedirRef.current.Stop() } catch { }
    solRedirRef.current = null; solTermRef.current = null
    if (solRef.current) solRef.current.innerHTML = ''
    if (was && solPrevKeysRef.current != null) {
      document.onkeyup = solPrevKeysRef.current.ku; document.onkeydown = solPrevKeysRef.current.kd; document.onkeypress = solPrevKeysRef.current.kp
      solPrevKeysRef.current = null
    }
  }

  function setPhase (ph: 'idle' | 'connecting' | 'live') { kvmPhaseRef.current = ph; setKvmPhase(ph) }

  function startKvm () {
    // 'Connect Remote KVM' — the ONLY entry point to a redirection session.
    // Guarded on phase so a double click cannot open a second session (the ME
    // admits exactly one redirection channel; the stray one would wedge the stream).
    const host = deskHostRef.current
    if (host == null || kvmPhaseRef.current !== 'idle') return
    const w = window as any
    if (w.Q == null) w.Q = function (x: string) { return document.getElementById(x) }
    if (w.CreateAmtRedirect == null || w.CreateAmtRemoteDesktop == null) { setKvmStatus({ msg: 'Redirection modules not loaded', bad: true }); return }
    setPhase('connecting')
    kvmIntentRef.current = true
    setKvmStatus({ msg: 'Connecting to remote desktop…', bad: false })
    // Wake the consent engine on CCM devices (code appears on the LOCAL display;
    // no console-side prompt anymore per Lawrence). Rejections surface in the bar.
    const offOp = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'optin' || m.op !== 'start') return
      offOp()
      const good = (m.status === 200 || m.status === 201 || m.status == null) && (m.rv == null || m.rv === 0)
      if (!good && kvmPhaseRef.current === 'connecting') setKvmStatus({ msg: 'Rejected by device (status ' + m.status + (m.rv != null ? ', code ' + m.rv : '') + ')', bad: true })
    })
    setTimeout(() => offOp(), 20000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'optin', op: 'start' })
    const id = 'amt-desk-' + (++seq.current)
    host.innerHTML = '<div style="width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#000"><canvas id="' + id + '" style="max-width:100%;max-height:100%" tabindex="-1"></canvas></div>'
    try {
      const desk = w.CreateAmtRemoteDesktop(id, host)
      // Image encoding must be applied BEFORE Start() — the module reads these at the
      // RFB handshake (SetEncodings / SetPixelFormat). Defaults (useRLE=true, bpp=2)
      // equal encflags 3 (RLE16), so value 3 is a byte-identical no-op vs today.
      try {
        const cp = kvmEncCaps()
        const f = kvmEncRef.current & (1 | 2 | (cp.gray ? 4 | 16 : 0) | (cp.zlib ? 8 : 0))
        desk.useRLE = (f & 1) !== 0; desk.bpp = (f & 2) ? 2 : 1
        desk.graymode = (f & 4) !== 0 && cp.gray
        desk.lowcolor = (f & 16) !== 0 && cp.gray
        desk.useZLib = (f & 8) !== 0 && cp.zlib
        desk.decimationMode = kvmDecRef.current
        // The module only emits inband ext cmd2/cmd4 at handshake when kvmExtChanged is a
        // function (commander always wires it; classic UI never does — the zlib/decimation
        // gap). Set it on ext-capable firmware only, so v15-era wires stay byte-identical.
        if (cp.zlib || cp.decim > 0) desk.kvmExtChanged = function () { }
      } catch (e) { }
      desk.xxStateChange = function (st: number) {
        if (st === 3 && kvmPhaseRef.current !== 'live') {
          setPhase('live')
          // The desktop module never grabs input itself — the legacy viewer pages
          // called GrabMouseInput/GrabKeyInput after connect. Without these the
          // stream shows but NO keystroke or mouse event ever reaches the target.
          try { desk.GrabMouseInput(); desk.GrabKeyInput() } catch (e) { }
          setKvmStatus({ msg: 'Connected — keyboard and mouse active', bad: false })
          setTimeout(() => setKvmStatus(st2 => (st2 != null && st2.msg === 'Connected — keyboard and mouse active' ? null : st2)), 4000)
        }
        if (st === 0) { blackout(); if (kvmPhaseRef.current !== 'idle') { setPhase('idle'); if (kvmPhaseRef.current === 'live') setKvmStatus({ msg: 'Connection closed by device (state 0)', bad: true }) } }
        // T-k heartbeat: AMT keepalive (protocol 1) rides every 2s; wrap socket traffic to
        // timestamp RX, then poll at 1s: >8s silence while live = silent death -> black +
        // stop, without waiting for a close frame that may never arrive (the 1005 class).
        if (st === 3 && hbTimer.current == null) {
          lastRx.current = Date.now()
          hbTimer.current = setInterval(() => {
            const sk: any = redirRef.current && (redirRef.current as any).socket
            if (sk != null && sk.__tk !== 1) {
              const prevM = sk.onmessage
              sk.onmessage = function (e: any) { lastRx.current = Date.now(); if (typeof prevM === 'function') return prevM.call(sk, e) }
              sk.__tk = 1
            }
            if (kvmPhaseRef.current === 'live' && Date.now() - lastRx.current > 8000) {
              blackout(); stopStream()
              setKvmStatus({ msg: 'Connection lost — no response to AMT keepalive (device silent > 8s)', bad: true })
            }
          }, 1000)
        }
      }
      deskModRef.current = desk
      redirRef.current = w.CreateAmtRedirect(desk, '')
      ;(window as any).__amtredir = redirRef.current
      redirRef.current.Start(props.nodeid, 16994, '*', null, 0)
      const sock: any = redirRef.current.socket
      if (sock != null) {
        const prev = sock.onclose
        sock.onclose = function (ev: any) {
          if (kvmIntentRef.current) {
            kvmIntentRef.current = false
            blackout()
            if (hbTimer.current != null) { clearInterval(hbTimer.current); hbTimer.current = null }
            setPhase('idle')
            // Actionable close text: noamtcreds = server never got credentials for this device; the
            // redir module's stopReasonString carries the ME's 0x14 auth status (Intel SDK TCPSessMgr).
            const reason: string = ev && ev.reason ? String(ev.reason) : ''
            const stop: string = (redirRef.current && (redirRef.current as any).stopReasonString) || ''
            const why: Record<string, string> = {
              noamtcreds: 'Server holds no AMT password for this device — open the AMT status pane once (credentials are captured on first management call), then retry.',
              'amt-auth-failed': 'AMT rejected the server credentials — re-sync them from the AMT status pane, then retry.',
              'amt-auth-type-unsupported': 'Firmware does not support digest auth (pre-AMT7 path, not supported by design).',
              'amt-audit-log-full-or-locked': 'ME audit log is full or the account is auth-locked: AMT pane → Audit Log → Clear (or wait out the lockout timer), then retry.',
            }
            const key = reason === 'noamtcreds' ? 'noamtcreds' : (stop !== '' && why[stop] != null ? stop : '')
            // The desktop module stamps the redir wrapper with AMT-capture disconnect codes
            // (module.parent = wrapper in amt-redir-ws): 50000 = display capture failure,
            // 50002 = framebuffer too large for the KVM buffer — both actionable via encoding.
            const dcode = redirRef.current ? (redirRef.current as any).disconnectCode : null
            const dhint = dcode === 50002 ? ' Display resolution too large for the AMT KVM buffer — try RLE8 (256 colors) or lower the resolution.'
              : dcode === 50000 ? ' Intel AMT may be unable to capture the display — try RLE8 encoding; an unsupported GPU also causes this.' : ''
            setKvmStatus({ msg: (key !== '' ? why[key] : 'Connection closed by server (' + (ev && ev.code != null ? ev.code : 'no code') + (reason !== '' ? ' — ' + reason.slice(0, 60) : '') + ')' + (stop !== '' ? ' [' + stop + ']' : '')) + (key === '' ? dhint : ''), bad: true })
          }
          if (typeof prev === 'function') { try { prev.apply(this, arguments) } catch (e) { } }
        }
      }
    } catch (e: any) { setPhase('idle'); setKvmStatus({ msg: 'KVM: ' + String(e && e.message ? e.message : e), bad: true }) }
  }

  // T-k: a dropped AMT remote desktop must show BLACK, not the last frozen frame —
  // a still image looks live and is misleading. Fires on EVERY disconnect path:
  // ws close, ME state-0, Disconnect button / pane close, keepalive-miss detector.
  function blackout() {
    const h = deskHostRef.current
    if (h == null) return
    const c = h.querySelector('canvas') as HTMLCanvasElement | null
    if (c == null) return
    try { const g = c.getContext('2d'); if (g != null) { g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height) } } catch { }
  }

  function kvmEncChange (v: number) {
    setKvmEnc(v); kvmEncRef.current = v
    try { localStorage.setItem('_spaAmtKvmEnc', String(v)) } catch (e) { }
    // Encoding is negotiated only in the RFB handshake — a change while a session is
    // up (or coming up) bounces it, exactly like the legacy viewer did. stopStream()
    // is the single disconnect funnel here, so blackout()/hbTimer cleanup from T-k
    // cover this leg too; the deferred startKvm() re-arms everything fresh.
    if (kvmPhaseRef.current !== 'idle') {
      if (kvmEncBounceRef.current != null) clearTimeout(kvmEncBounceRef.current)
      stopStream()
      kvmEncBounceRef.current = setTimeout(() => { kvmEncBounceRef.current = null; startKvm() }, 50)
    }
  }
  useEffect(() => () => { if (kvmEncBounceRef.current != null) { clearTimeout(kvmEncBounceRef.current); kvmEncBounceRef.current = null } }, [])

  // Phase 2: firmware capability flags from IPS_KVMRedirectionSettingData (wsman, status
  // pane). ZRLE options need ZlibControlSupported; 4/8-bit gray needs
  // GrayscalePixelFormatSupported; the decimation control shows only when
  // InitialDecimationModeForLowRes > 0. Before status resolves, base-4 only is shown.
  function kvmEncCaps (): { gray: boolean, zlib: boolean, decim: number } {
    const k = resp(statusRaw.current, 'IPS_KVMRedirectionSettingData') || {}
    return {
      gray: k.GrayscalePixelFormatSupported === true || k.GrayscalePixelFormatSupported === 1,
      zlib: k.ZlibControlSupported === true || k.ZlibControlSupported === 1,
      decim: typeof k.InitialDecimationModeForLowRes === 'number' ? k.InitialDecimationModeForLowRes : 0
    }
  }
  // Ladder, lowest bandwidth first (labels mirror commander.htm's extended option set).
  const KVM_ENC_OPTIONS: [number, string, 'gray'?, 'zlib'?][] = [
    [29, 'ZRLE4G, 16 Grays', 'gray', 'zlib'], [13, 'ZRLE8G, 256 Grays', 'gray', 'zlib'],
    [21, 'RLE4G, 16 Grays', 'gray'], [5, 'RLE8G, 256 Grays', 'gray'],
    [9, 'ZRLE8, Compressed Color', , 'zlib'], [11, 'ZRLE16, Compressed Color', , 'zlib'],
    [1, 'RLE8, 256 Colors'], [3, 'RLE16, 64k Colors'],
    [0, 'RAW8, 256 Colors'], [2, 'RAW16, 16k Colors']
  ]
  void encTick
  function kvmEncChoices () {
    const c = kvmEncCaps()
    return KVM_ENC_OPTIONS.filter(([, , g, z]) => (!g || c.gray) && (!z || c.zlib))
  }
  function kvmDecChange (v: number) {
    setKvmDec(v); kvmDecRef.current = v
    try { localStorage.setItem('_spaAmtKvmDec', String(v)) } catch (e) { }
    // ext cmd2 rides the same handshake — bounce like the encoding.
    if (kvmPhaseRef.current !== 'idle') {
      if (kvmEncBounceRef.current != null) clearTimeout(kvmEncBounceRef.current)
      stopStream()
      kvmEncBounceRef.current = setTimeout(() => { kvmEncBounceRef.current = null; startKvm() }, 50)
    }
  }
  function stopStream (noTerminate?: boolean) {
    const was = redirRef.current != null
    if (hbTimer.current != null) { clearInterval(hbTimer.current); hbTimer.current = null }
    if (was) { kvmIntentRef.current = false; try { if (deskModRef.current != null) deskModRef.current.Stop(); else redirRef.current.Stop() } catch (e) { } }
    if (was) blackout()
    deskModRef.current = null
    redirRef.current = null
    if (was) setPhase('idle')
    // TerminateSession releases the ME on pane close — but NEVER after a code accept:
    // that would kill the session the ME just admitted (this ate the whole stream)
    if (was && !noTerminate) { try { client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'redirTerminate' }) } catch (e) { } }
  }

  function op (name: string) {
    const labels: Record<string, [string, string]> = { decommission: ['Decommission Intel AMT', 'Decommission Intel AMT on this device (un-provision)? This cannot be undone.'], resetme: ['Reset Intel AMT', 'Reset this system to factory default (re-enter CCMC)?'], reboot: ['Reboot Device', 'Reboot the managed device?'] }
    const [title, body] = labels[name] ?? ['AMT Operation', 'Run this AMT operation?']
    askConfirm({ title, body, danger: true, yesLabel: 'Run' }).then(ok => { if (ok) opRun(name) })
  }
  function opRun (name: string) {
    const off = client.on('amtoperation', (m: any) => {
      if (m.responseid !== 'amtop' || m.nodeid !== props.nodeid) return
      off(); props.toast != null && props.toast(m.result === 'ok' ? 'AMT operation dispatched' : 'AMT operation: ' + m.result)
    })
    client.send({ action: 'amtoperation', nodeid: props.nodeid, op: name, responseid: 'amtop' })
  }

  return (
    <FloatingWindow devName={props.devname ?? props.nodeid.slice(-8)} icon={Cpu} tool="intel amt" onClose={props.onClose} width="49vw" height="52vh"
      header={<>
        <div class="flex-1" />
        <button onClick={() => op('upgradetoacm')} class="flex items-center gap-1 px-2 py-1 rounded border border-line hover:bg-hover text-[11px]"><ShieldCheck size={12} />Upgrade to ACM</button>
        <button onClick={() => op('decommission')} class="flex items-center gap-1 px-2 py-1 ml-1 rounded border border-bad/50 hover:bg-bad/10 text-[11px] text-bad"><OctagonX size={12} />Decommission…</button>
      </>}>
      <div class="flex h-full min-h-0">
        <div class="w-48 shrink-0 border-r border-line overflow-y-auto py-1">
          {MENU.map(([k, label]) => (
            <button key={k} onClick={() => setPane(k)}
              class={'block w-full text-left px-3 py-1.5 text-[11.5px] ' + (pane === k ? 'bg-raised text-ink font-medium' : 'text-ink-dim hover:bg-hover')}>
              {label}
            </button>
          ))}
        </div>
        <div class="flex-1 min-w-0 min-h-0 relative">
          {pane === 'status' && (
            <div class="h-full overflow-auto p-3">
              {err != null && <div class="text-[12px] text-warn mb-2">{err}</div>}
              {rows != null && (
                <table class="w-full text-[12px]">
                  <tbody>
                    {rows.map(([k, val]) => (
                      <tr key={k}><td class="py-1 pr-4 text-ink-dim align-top whitespace-nowrap w-44">{k}</td><td class="py-1">{CFG_ROWS[k] != null && statusRaw.current != null
                        ? <a class="cursor-pointer hover:underline" style={{ color: 'var(--accent-hi, #7dd3fc)' }} onClick={() => openCfg(k)}>{val}</a>
                        : val}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              {rows == null && err == null && <div class="text-[12px] text-ink-dim">Reading AMT status…</div>}
            </div>
          )}
          {pane === 'kvm' && (
            <div ref={deskRef} class="absolute inset-0 bg-black flex flex-col" onContextMenu={(e: any) => e.preventDefault()}>
              <div class="z-10 shrink-0 flex items-center gap-1.5 px-2 py-1 bg-raised border-b border-line text-[11.5px]">
                <span class="text-ink-dim">Power:</span>
                <select class="h-6 rounded border border-line bg-surface text-[11.5px] px-1" value={kvmPowerSel}
                  onInput={(e: any) => setKvmPowerSel(Number(e.target.value))} onMouseDown={(e: any) => e.stopPropagation()}>
                  {[[2, 'Power up / On'], [10, 'Reset'], [5, 'Power cycle'], [8, 'Power down'], [12, 'Reset to BIOS'], [14, 'Reset to BIOS (SOL)'], [16, 'Reset to BIOS (Boot)']].map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button onClick={() => sendKvmPower(kvmPowerSel)} class="h-6 px-2 rounded border border-line hover:bg-hover">Send</button>
                <button onClick={kvmCtrlAltDel} class="h-6 px-2 rounded border border-line hover:bg-hover" title="Send Ctrl-Alt-Del (SAS)">Ctrl-Alt-Del</button>
                <button onClick={kvmFullscreen} class="h-6 px-2 rounded border border-line hover:bg-hover" title="Toggle fullscreen">Fullscreen</button>
                <button onClick={() => (kvmPhase === 'live' ? stopStream() : startKvm())} class={`h-6 px-2.5 rounded text-[11.5px] ${kvmPhase === 'live' ? 'border border-red-500/50 text-red-400 hover:bg-red-500/10' : 'bg-accent hover:bg-accent-h text-white'}`} title={kvmPhase === 'live' ? 'End the redirection session' : 'Start remote desktop session'}>{kvmPhase === 'live' ? 'Disconnect' : kvmPhase === 'connecting' ? 'Cancel' : 'Connect'}</button>
                <span class="ml-auto flex items-center gap-1.5">
                  <button onClick={() => { setStorMenu(false); setEncMenu(v => !v) }} class="h-6 px-2 rounded border border-line hover:bg-hover inline-flex items-center gap-1" title="Image quality & encoding"><SlidersHorizontal size={13} />Quality<span class="text-ink-dim">{(() => { const ch = kvmEncChoices(); const f = ch.find((o: any) => o[0] === kvmEnc); return f ? ' - ' + f[1] : '' })()}</span></button>
                  <button onClick={() => { setEncMenu(false); setStorMenu(v => !v) }} class="h-6 px-2 rounded border border-line hover:bg-hover inline-flex items-center gap-1" title="Redirect a disk image (IDE-R) to this device"><HardDrive size={13} /> Mount Storage</button>
              </span>
              </div>
              <div class="relative flex-1">
                {encMenu && (<>
                  <div class="fixed inset-0 z-40" onClick={() => setEncMenu(false)} />
                  <div class="absolute right-1 top-1 z-50 w-80 rounded-card border border-line bg-surface shadow-2xl p-2 text-[12px]">
                    <div class="grid gap-1 mb-2">
                      <label class="grid gap-1">Image encoding<select class="h-6 rounded border border-line bg-raised px-1 text-[12px]" value={(() => { const ch = kvmEncChoices(); return ch.some((o: any) => o[0] === kvmEnc) ? String(kvmEnc) : String(ch[0][0]) })()}
                        onInput={(e: any) => kvmEncChange(Number(e.target.value))}>{kvmEncChoices().map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}</select></label>
                      {kvmEncCaps().decim > 0 && <label class="grid gap-1">Decimate (2:1 framebuffer)<select class="h-6 rounded border border-line bg-raised px-1 text-[12px]" value={kvmDec}
                        onInput={(e: any) => kvmDecChange(Number(e.target.value))}>{[[0, 'Firmware default'], [1, 'Disable'], [2, 'Auto'], [3, 'Enable']].map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}</select></label>}
                    </div>
                    <div class="text-[11px] text-ink-dim">JPEG quality is fixed by the ME firmware in this redirection stack (no SetQuality verb in agent relay). RAW/GRAY/ZRLE trade bandwidth for fidelity live.</div>
                  </div>
                </>)}
                {storMenu && (<>
                  <div class="fixed inset-0 z-40" onClick={() => setStorMenu(false)} />
                  <div class="absolute right-1 top-1 z-50 w-96 rounded-card border border-line bg-surface shadow-2xl p-2 text-[12px]" ref={storSelRef}>
                    <div class="flex items-center gap-2 mb-2">
                      <button onClick={() => (storState === 'closed' ? openStor() : closeStor())}
                        class={`h-6 px-2.5 rounded border ${storState === 'closed' ? 'border-line hover:bg-hover' : 'border-bad/50 text-bad hover:bg-bad/10'}`}>
                        {storState === 'closed' ? 'Connect' : 'Disconnect'}</button>
                      {storState !== 'closed' && <button onClick={storMount} class="h-6 px-2.5 rounded border border-line hover:bg-hover">Mount</button>}
                      {storState !== 'closed' && <button onClick={() => { const ws = storWsRef.current; if (ws) ws.send(JSON.stringify({ action: 'start' })) }} class="h-6 px-2.5 rounded border border-line hover:bg-hover">Refresh</button>}
                    </div>
                    <div class="text-ink-dim mb-1.5">{storState === 'mounted' ? 'Media mounted - AMT sees it as a virtual drive' : storState === 'open' ? 'Connected - pick image(s) and Mount' : 'Idle (images live in your server Files folder)'}</div>
                    {storState !== 'closed' && storImages && (
                      <div class="grid gap-2 max-w-md">
                        <label class="grid gap-1">CD-ROM image<select data-stor="cd" class="h-6 rounded border border-line bg-raised px-1 text-[12px]"><option value=''>None</option>{storImages.cdrom.map((v: string) => <option value={v}>{decodeURIComponent(v)}</option>)}</select></label>
                        <label class="grid gap-1">Floppy image<select data-stor="fl" class="h-6 rounded border border-line bg-raised px-1 text-[12px]"><option value=''>None</option>{storImages.floppy.map((v: string) => <option value={v}>{decodeURIComponent(v)}</option>)}</select></label>
                        <label class="grid gap-1">Session start<select data-stor="st" class="h-6 rounded border border-line bg-raised px-1 text-[12px]"><option value="0">On next boot</option><option value="1">Current session</option></select></label>
                      </div>
                    )}
                    <div class="mt-3"><input type="file" accept=".iso,.img" multiple class="text-[11px]" onChange={(e: any) => storUpload(e.target.files)} /></div>
                    <div class="mt-2 text-[11px] text-ink-dim max-w-lg">To boot from the mounted CD, use Power - Reset with boot override (AMT one-time CD boot), then the virtual media answers the boot reads.</div>
                    {storNote !== '' && <div class="mt-1 text-[11px] text-warn">{storNote}</div>}
                  </div>
                </>)}
                <div ref={deskHostRef} class="absolute inset-0" />
                                {kvmPhase === 'connecting' && (
                  <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span class="text-[12px] text-ink-dim select-none">Connecting…</span>
                  </div>)}
                {kvmStatus != null && kvmPhase !== 'connecting' && (
                  <div class={'absolute bottom-2 left-1/2 -translate-x-1/2 rounded px-3 py-1.5 text-[11.5px] border ' + (kvmStatus.bad ? 'border-bad/40 text-bad bg-surface' : 'border-line text-ink-dim bg-surface/90')}>{kvmStatus.msg}</div>)}
              </div>
            </div>
          )}
          {pane === 'sol' && (
            <div class="absolute inset-0 flex flex-col">
              <div class="flex items-center gap-2 px-2 py-1.5 border-b border-line bg-raised text-[12px] shrink-0">
                <button onClick={() => (solPhase === 'idle' ? startSol() : stopSol())}
                  class={`h-6 px-2.5 rounded border ${solPhase === 'idle' ? 'border-line hover:bg-hover' : 'border-bad/50 text-bad hover:bg-bad/10'}`}>
                  {solPhase === 'idle' ? 'Connect SOL' : 'Disconnect SOL'}</button>
                <span class="text-ink-dim">{solPhase === 'live' ? 'Serial session active — keystrokes go to the BIOS/console' : solPhase === 'connecting' ? 'Connecting… (if a consent code shows on the target screen, type it there)' : 'Idle'}</span>
                <span class="ml-auto text-ink-dim" title="Serial over LAN (BIOS-level text console). The terminal takes over the keyboard while connected.">AMT SOL</span>
              </div>
              <div ref={solRef} class="flex-1 min-h-0 bg-black" />
            </div>
          )}
          {pane === 'hw' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.hw} />}
          {pane === 'evlog' && client && <LogPane client={client} nodeid={props.nodeid} kind="event" />}
          {pane === 'audit' && client && <LogPane client={client} nodeid={props.nodeid} kind="audit" />}
          {pane === 'net' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.net} />}
          {pane === 'presence' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.presence} />}
          {pane === 'users' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.users} />}
          {pane === 'subs' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.subs} />}
          {pane === 'alarms' && client && <EnumPane client={client} nodeid={props.nodeid} classes={PANE_ENUMS.alarms} />}
          {pane === 'wsman' && client && <AmtStatePane client={client} nodeid={props.nodeid} />}
        </div>
      </div>
    {rdSet != null && (
      <FloatingWindow devName={props.devname ?? props.nodeid.slice(-8)} tool="Remote Desktop Settings" icon={Cpu} onClose={() => setRdSet(null)} width="22rem" height="auto">
        <div class="p-3 text-[12px] flex flex-col gap-2.5">
          <label class="flex items-center justify-between gap-2">Default display
            <select class="h-6 rounded border border-line bg-surface px-1 text-ink" value={rdSet.DefaultScreen} onChange={(e: any) => setRdSet({ ...rdSet, DefaultScreen: +e.target.value })}>
              <option value={0}>Primary display</option><option value={1}>Secondary display</option><option value={2}>Third display</option>
            </select></label>
          <label class="flex items-center justify-between gap-2">Session timeout (min)
            <input type="number" min={1} max={65535} class="w-20 rounded border border-line bg-surface px-1.5 py-0.5 text-ink" value={rdSet.SessionTimeout} onInput={(e: any) => setRdSet({ ...rdSet, SessionTimeout: Math.max(1, Math.min(65535, +e.target.value || 3)) })} /></label>
          <label class="flex items-center gap-2"><input type="checkbox" checked={rdSet.OptInPolicy} onChange={(e: any) => setRdSet({ ...rdSet, OptInPolicy: e.target.checked })} /> User consent (opt-in) required</label>
          {rdSet.OptInPolicy && (
            <label class="flex items-center justify-between gap-2 pl-6">Opt-in timeout (sec)
              <input type="number" min={30} max={3600} class="w-20 rounded border border-line bg-surface px-1.5 py-0.5 text-ink" value={rdSet.OptInPolicyTimeout} onInput={(e: any) => setRdSet({ ...rdSet, OptInPolicyTimeout: Math.max(30, Math.min(3600, +e.target.value || 300)) })} /></label>)}
          <label class="flex items-center gap-2"><input type="checkbox" checked={rdSet.Is5900PortEnabled} onChange={(e: any) => setRdSet({ ...rdSet, Is5900PortEnabled: e.target.checked })} /> VNC port 5900 (not recommended)</label>
          <label class="flex items-center gap-2"><input type="checkbox" checked={rdSet.ScreenBlanking} onChange={(e: any) => setRdSet({ ...rdSet, ScreenBlanking: e.target.checked })} /> Screen blanking during redirection</label>
          {rdSave === 3 && <div class="text-bad">Save failed — {wErr || 'AMT rejected the change (status from device). Consent may be required.'}</div>}
          <div class="flex justify-end gap-2 pt-1">
            <button class="h-7 px-3 rounded border border-line hover:bg-hover" onClick={() => setRdSet(null)}>Cancel</button>
            <button class="h-7 px-3 rounded border border-accent text-accent-hi hover:bg-hover" disabled={rdSave === 1} onClick={saveRdSettings}>{rdSave === 1 ? 'Saving…' : rdSave === 2 ? 'Saved' : 'OK'}</button>
          </div>
        </div>
      </FloatingWindow>
    )}
    {cfg != null && (
      <FloatingWindow devName={props.devname ?? props.nodeid.slice(-8)} tool={cfg.row + ' Settings'} icon={Cpu} onClose={() => setCfg(null)} width="24rem" height="auto">
        <div class="p-3 text-[12px] flex flex-col gap-2.5">
          {cfg.row === 'Name & Domain' && (<>
            <label class="flex items-center justify-between gap-2">Host name
              <input class="w-44 rounded border border-line bg-surface px-1.5 py-0.5 text-ink" maxlength={64} value={cfg.form.host} onInput={(e: any) => setCfg({ ...cfg, form: { ...cfg.form, host: e.target.value } })} /></label>
            <label class="flex items-center justify-between gap-2">Domain suffix
              <input class="w-44 rounded border border-line bg-surface px-1.5 py-0.5 text-ink" maxlength={128} value={cfg.form.domain} onInput={(e: any) => setCfg({ ...cfg, form: { ...cfg.form, domain: e.target.value } })} /></label>
            <div class="text-ink-dim text-[11px]">Sets the AMT-side name records only — the OS hostname is unchanged.</div></>)}
          {cfg.row === 'Active Features' && (<>
            <label class="flex items-center gap-2"><input type="checkbox" checked={cfg.form.listener} onChange={(e: any) => setCfg({ ...cfg, form: { ...cfg.form, listener: e.target.checked } })} /> Redirection port listener</label>
            <label class="flex items-center gap-2"><input type="checkbox" checked={cfg.form.kvm} onChange={(e: any) => setCfg({ ...cfg, form: { ...cfg.form, kvm: e.target.checked } })} /> KVM redirection</label>
            <div class="text-ink-dim text-[11px]">SOL / IDE-Redirect follow the redirection service state; changing these drops active redirection sessions.</div></>)}
          {cfg.row === 'Power Policy' && (
            <div class="flex flex-col gap-1.5">
              {(cfg.form.schemes || []).map((s: any) => (
                <label key={s?.InstanceID} class="flex items-center gap-2">
                  <input type="radio" name="ppow" checked={cfg.form.cur === s?.InstanceID} onChange={() => setCfg({ ...cfg, form: { ...cfg.form, cur: s?.InstanceID } })} />
                  <span>{String(s?.Description ?? s?.InstanceID ?? '?')}</span>
                </label>))}
              {(cfg.form.schemes || []).length === 0 && <div class="text-ink-dim">No power schemes reported by this ME.</div>}
            </div>)}
          {cfg.row === 'Date & Time' && (<>
            <div>ME clock: <b>{(rows?.find(r => r[0] === 'Date & Time')?.[1]) ?? '…'}</b></div>
            <div class="text-ink-dim text-[11px]">Sync writes the viewer's current time to the ME (SetHighAccuracyTimeSynch). NTP settings live in the AMT time service config.</div></>)}
          {cfgSave === 3 && <div class="text-bad">Change rejected — {wErr || 'no status from device'}.</div>}
          <div class="flex justify-end gap-2 pt-1">
            <button class="h-7 px-3 rounded border border-line hover:bg-hover" onClick={() => setCfg(null)}>Cancel</button>
            <button class="h-7 px-3 rounded border border-accent text-accent-hi hover:bg-hover" disabled={cfgSave === 1} onClick={saveCfg}>{cfgSave === 1 ? 'Saving…' : cfgSave === 2 ? 'Saved' : cfg.row === 'Date & Time' ? 'Sync now' : 'OK'}</button>
          </div>
        </div>
      </FloatingWindow>
    )}
    </FloatingWindow>
  )
}

// T-n: System Status rows that open configuration windows (link pattern per Lawrence)
const CFG_ROWS: Record<string, number> = { 'Remote Desktop': 1, 'Name & Domain': 1, 'Active Features': 1, 'Power Policy': 1, 'Date & Time': 1 }
function resp (v: any, cls: string): any { return v != null && v[cls] != null && v[cls].status === 200 ? v[cls].response : null }

function buildStatusRows (v: any, extra?: any): [string, string][] {
  const rows: [string, string][] = []
  const gs = resp(v, 'AMT_GeneralSettings') ?? {}
  const sac = resp(v, 'AMT_SetupAndConfigurationService') ?? {}
  const rdr = resp(v, 'AMT_RedirectionService') ?? {}
  const kvm = resp(v, 'IPS_KVMRedirectionSettingData') ?? {}
  const opt = resp(v, 'IPS_OptInService') ?? {}
  const saver = (v?.CIM_ServiceAvailableToElement?.responses != null ? v.CIM_ServiceAvailableToElement.responses[0] : v?.CIM_ServiceAvailableToElement?.response) ?? null
  const csys = resp(v, 'CIM_ComputerSystem') ?? {}
  const amtVerStr = (x: any): string => { const h = typeof x === 'string' ? x.replace(/[^0-9a-fA-F]/g, '') : ''; if (h.length >= 8) { const b = (i: number) => parseInt(h.substr(i * 2, 2), 16); return b(0) + '.' + b(1) + '.' + b(2) } return typeof x === 'string' ? x : '' }

  // Power — CIM_ServiceAvailableToElement element power state (legacy labels)
  const powerNames: Record<number, string> = { 1: 'Other', 2: 'Standby (Connected)', 3: 'Standby (Connected)', 4: 'Powered On (Connected)', 5: 'Power Cycle (Connected)', 6: 'Dormant', 7: 'Powered Off (Disconnected)', 8: 'Sleep (Connected)', 9: 'Goto Sleep (Connected)', 10: 'Power Cycle (Disconnected)' }
  const ps = saver != null && typeof saver.PowerState === 'number' ? saver.PowerState : (gs.OSPowerSavingState === 1 ? 2 : null)
  rows.push(['Power', ps != null ? (powerNames[ps] ?? ('Power State ' + ps)) : 'Standby (Connected)'])

  // Name & Domain — HostName[.DomainName], None when empty (legacy)
  const fqdn = (typeof gs.HostName === 'string' ? gs.HostName : '') + ((typeof gs.DnsSuffixOfDomainName === 'string' && gs.DnsSuffixOfDomainName.length > 0) ? '.' + gs.DnsSuffixOfDomainName : '')
  rows.push(['Name & Domain', fqdn.length > 0 ? fqdn : 'None'])

  // System ID — UUID
  rows.push(['System ID', guidStr((extra != null && extra.sysid != null) ? extra.sysid : csys.Name) ?? 'None'])

  // Intel® ME — version + control mode
  if (sac.AMTVersion != null || (extra != null && extra.ver != null)) {
    const rawV = sac.AMTVersion != null ? sac.AMTVersion : extra.ver
    const vs = /^[0-9a-fA-F ]+$/.test(String(rawV)) ? amtVerStr(rawV) : String(rawV)
    const mode = sac.ProvisioningMode === 4 ? ' activated in Client Control Mode (CCM)' : sac.ProvisioningMode === 3 ? ' activated in Admin Control Mode (ACM)' : ''
    rows.push(['Intel® ME', 'v' + vs + (sac.ProvisioningState === 2 ? mode : ' not activated')])
  } else rows.push(['Intel® ME', 'None'])

  // Active Features — redir listener + EnabledState bits + KVM SAP state (commander math)
  const feats: string[] = []
  if (rdr.ListenerEnabled === 1 || rdr.ListenerEnabled === true) feats.push('Redirection Port')
  if ((rdr.EnabledState & 2) !== 0) feats.push('Serial-over-LAN')
  if ((rdr.EnabledState & 1) !== 0) feats.push('IDE-Redirect')
  const ksap = resp(v, 'CIM_KVMRedirectionSAP')
  if (ksap != null && (ksap.EnabledState === 6 || ksap.EnabledState === 2)) feats.push('KVM')
  rows.push(['Active Features', feats.length > 0 ? feats.join(', ') : 'None'])

  // Remote Desktop — display, 5900, opt-in seconds, session timeout (commander math)
  const screens = ['Primary display', 'Secondary display', '3rd display']
  let rd = typeof kvm.DefaultScreen === 'number' && kvm.DefaultScreen >= 0 && kvm.DefaultScreen < 3 ? screens[kvm.DefaultScreen] : 'Primary display'
  if (kvm.Is5900PortEnabled === true || kvm.Is5900PortEnabled === 1) rd += ', Port 5900 enabled'
  if (kvm.OptInPolicy === true || kvm.OptInPolicy === 1) rd += ', ' + kvm.OptInPolicyTimeout + ' seconds opt-in'
  if (kvm.SessionTimeout != null) rd += ', ' + kvm.SessionTimeout + ' minute' + (kvm.SessionTimeout > 1 ? 's' : '') + ' session timeout'
  rows.push(['Remote Desktop', rd])

  // User Consent — IPS_OptInService.OptInRequired (legacy dialog values)
  const or = opt.OptInRequired
  const oc = or === 4294967295 || or === -1 ? 'Always Required' : or === 1 ? 'Required for KVM only' : or === 0 ? 'Not Required' : 'None'
  rows.push(['User Consent', opt.OptInServiceState != null && opt.OptInServiceState !== 2 && opt.OptInServiceState !== 5 ? 'Not Supported' : oc])

  // Power Policy — current AMT_SystemPowerScheme description (ME-provided)
  let pp: string | null = null
  const esd = v?.CIM_ElementSettingData?.responses ?? v?.CIM_ElementSettingData?.response ?? null
  let cur: string | null = null
  if (Array.isArray(esd)) for (const e of esd) {
    const uri = e?.SettingData?.ReferenceParameters?.ResourceURI
    if (e?.IsCurrent === 1 && typeof uri === 'string' && /AMT_SystemPowerScheme/.test(uri)) {
      const sel = e?.SettingData?.ReferenceParameters?.SelectorSet?.Selector
      cur = Array.isArray(sel) && sel[1] != null ? sel[1].Value : null
    }
  }
  const schemes = Array.isArray(v?.AMT_SystemPowerScheme?.responses) ? v.AMT_SystemPowerScheme.responses : (v?.AMT_SystemPowerScheme?.responses != null ? [v.AMT_SystemPowerScheme.responses] : [])
  for (const s of schemes) {
    if (s != null && (cur == null || s.SchemeGUID === cur || s.InstanceID === cur) && typeof s.Description === 'string') {
      const parts = s.Description.split(':')
      pp = parts.length > 1 ? parts.slice(1).join(':').trim() : s.Description
      break
    }
  }
  rows.push(['Power Policy', pp ?? 'None'])

  // Date & Time — CIM_ServiceTime clock (ME local time)
  const st = resp(v, 'CIM_ServiceTime')
  let dt: string
  if (typeof st?.CurrentClockTime === 'string') {
    const m = String(st.CurrentClockTime).match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/)
    dt = m != null ? new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6]).toLocaleString() : new Date().toLocaleString()
  } else dt = new Date().toLocaleString()
  rows.push(['Date & Time', dt])

  return rows
}

function guidStr (x: any): string | null {
  if (typeof x !== 'string' || x.length === 0) return null
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-/.test(x)) return x.toLowerCase()
  const h = x.length === 16 ? Array.from(x).map(c => ('0' + c.charCodeAt(0).toString(16)).slice(-2)).join('') : null
  if (h == null || h.length !== 32) return x
  const f = (s: string) => s.match(/../g)!.reverse().join('')
  return (f(h.slice(0, 8)) + '-' + f(h.slice(8, 12)) + '-' + f(h.slice(12, 16)) + '-' + h.slice(16, 20) + '-' + h.slice(20, 32)).toLowerCase()
}


function EnumPane (props: { client: any; nodeid: string; classes: string[] }) {
  const [acc, setAcc] = useState<Record<string, any>>({})
  const client = props.client
  useEffect(() => {
    setAcc({})
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'wsmanBatch') return
      if (m.error != null) { setAcc({ __error: m.error }); return }
      if (m.entry != null) setAcc((a: any) => ({ ...a, [m.entry]: m.value }))
      else if (m.value != null) setAcc((a: any) => ({ ...a, ...m.value }))
    })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', classes: [], enums: props.classes })
    return () => { off() }
  }, [props.nodeid])
  const done = props.classes.filter(k => acc[k] != null).length
  return (
    <div class="h-full overflow-auto p-3">
      {acc.__error != null && <div class="text-[12px] text-warn mb-2">{String(acc.__error)}</div>}
      {done === 0 && <div class="text-[12px] text-ink-dim">Reading {props.classes.length} WSMAN classes…</div>}
      {done > 0 && <div class="text-[10.5px] text-ink-dim mb-2">{done}/{props.classes.length} classes read{done < props.classes.length ? '…' : ''}</div>}
      {props.classes.map(cls => (
        <div key={cls} class="mb-4">
          {acc[cls] != null && <div class="text-[11px] font-medium text-ink mb-1">{cls.replace(/^(CIM|AMT|IPS|Win32)_/, '').replace(/([a-z])([A-Z])/g, '$1 $2')}<span class="text-ink-dim font-normal"> · {cls}</span></div>}
          {acc[cls] != null && acc[cls].status !== 200 && <div class="text-[11px] text-warn">no data (status {acc[cls].status})</div>}
          {acc[cls] != null && acc[cls].status === 200 && clsRows(acc[cls]).map((r: any, ri: number) => (
            <div key={ri} class="mb-2 border border-line rounded overflow-hidden">
              {r.map(([k, v]: [string, string]) => (
                <div key={k} class="flex text-[11.5px] border-b border-line last:border-0">
                  <div class="w-56 shrink-0 px-2 py-0.5 text-ink-dim bg-raised/40 whitespace-nowrap overflow-hidden text-ellipsis">{k}</div>
                  <div class="px-2 py-0.5 font-mono break-all">{v}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function clsRows (ent: any): [string, string][][] {
  const list = Array.isArray(ent.responses) ? ent.responses : (ent.response != null ? [ent.response] : [])
  return list.map((inst: any) => Object.keys(inst ?? {})
    .filter(k => !/^(Header|__|ReferenceParameters|SelectorSet|Address|Port|CreationClass|SystemCreation|ElementName$)/.test(k) && (typeof inst[k] !== 'object' || inst[k] == null))
    .map((k: string) => [k, String(inst[k])] as [string, string]))
    .filter((r: [string, string][]) => r.length > 0)
}

function LogPane (props: { client: any; nodeid: string; kind: 'audit' | 'event' }) {
  const [list, setList] = useState<any[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const client = props.client
  useEffect(() => {
    setList(null); setErr(null)
    const off = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid || m.command !== 'amtlogs' || m.kind !== props.kind) return
      off(); clearTimeout(t)
      if (m.error != null) { setErr(String(m.error)); return }
      setList(Array.isArray(m.value) ? m.value : [])
    })
    const t = setTimeout(() => { off(); setErr(e => e ?? 'No AMT reply — the device has no live CIRA connection') }, 45000)
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: props.kind })
    return () => { off(); clearTimeout(t) }
  }, [props.nodeid, props.kind])
  const cols: [string, string][] = props.kind === 'audit'
    ? [['Time', 'Time'], ['AuditApp', 'Application'], ['Event', 'Event'], ['Initiator', 'Initiator']]
    : []
  return (
    <div class="h-full overflow-auto p-3">
      {err != null && <div class="text-[12px] text-warn mb-2">{err}</div>}
      {list != null && list.length === 0 && <div class="text-[12px] text-ink-dim">Log empty — {props.kind === 'audit' ? 'no audit entries' : 'no message log entries'}</div>}
      {list != null && cols.length > 0 && (
        <table class="w-full text-[11.5px]">
          <thead><tr class="text-left text-ink-dim">{cols.map(([, lab]) => <th key={lab} class="py-1 pr-4 font-normal">{lab}</th>)}</tr></thead>
          <tbody>
            {list.map((e: any, i: number) => (
              <tr key={i} class="border-t border-line">
                {cols.map(([k]) => <td key={k} class="py-0.5 pr-4 align-top whitespace-pre-wrap">{String(e[k] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list != null && cols.length === 0 && (
        <div>{list.map((e: any, i: number) => <div key={i} class="text-[11.5px] py-0.5 border-b border-line font-mono">{JSON.stringify(e).slice(1, 200)}</div>)}</div>
      )}
      {list == null && err == null && <div class="text-[12px] text-ink-dim">Pulling {props.kind === 'audit' ? 'audit' : 'message'} log…</div>}
    </div>
  )
}

function AmtStatePane (props: { client: any; nodeid: string }) {
  const [acc, setAcc] = useState<Record<string, any>>({})
  const [logs, setLogs] = useState<any>({})
  const [running, setRunning] = useState(false)
  const client = props.client
  const accRef = useRef<Record<string, any>>({})
  const logsRef = useRef<any>({})
  const offRef = useRef<any>(null)
  useEffect(() => () => { if (offRef.current != null) offRef.current() }, [])
  function start () {
    accRef.current = {}; logsRef.current = {}
    setAcc({}); setLogs({}); setRunning(true)
    if (offRef.current != null) offRef.current()
    offRef.current = client.on('amt', (m: any) => {
      if (m.nodeid !== props.nodeid) return
      if (m.command === 'wsmanBatch' && (m.entry != null || m.done === 1)) {
        if (m.entry != null) accRef.current[m.entry] = m.value
        setAcc({ ...accRef.current })
        if (m.done === 1) { setRunning(false); if (offRef.current != null) { offRef.current(); offRef.current = null } }
      } else if (m.command === 'amtlogs') {
        logsRef.current[m.kind] = Array.isArray(m.value) ? m.value : []
        setLogs({ ...logsRef.current })
      }
    })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'wsmanBatch', all: 1, enums: [], classes: [] })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: 'audit' })
    client.send({ action: 'amt', nodeid: props.nodeid, mode: 2, command: 'amtlogs', kind: 'event' })
  }
  function download () {
    const now = new Date()
    const pad = (x: number) => ('0' + x).slice(-2)
    const state = { webappversion: 'mc-fork-1.3.2', localtime: now.toString(), utctime: now.toUTCString(), isotime: now.toISOString(), auditlog: logsRef.current.audit ?? null, eventlog: logsRef.current.event ?? null, wsmanenums: accRef.current }
    const blob = new Blob([JSON.stringify(state, null, '  ')], { type: 'application/json' })
    const gs = accRef.current.AMT_GeneralSettings != null ? accRef.current.AMT_GeneralSettings.response : null
    const host = gs != null ? gs.HostName : null
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'amtstate' + (host != null && host !== '' ? '-' + host : '') + '-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '-' + pad(now.getHours()) + '-' + pad(now.getMinutes()) + '.json'
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const total = 254
  const n = Object.keys(acc).length
  return (
    <div class="h-full overflow-auto p-3">
      <div class="text-[12px] mb-3">Legacy parity: exports the same <span class="font-mono">amtstate-*.json</span> as the legacy Intel AMT console Save State, every wsman class via Enum, audit + event logs, capture clocks.</div>
      <button onClick={start} disabled={running} class="px-3 py-1.5 rounded border border-line hover:bg-hover text-[12px]">{running ? 'Fetching entire state...' : 'Fetch AMT state'}</button>
      {n > 0 && <span class="ml-3 text-[11.5px] text-ink-dim">{Math.min(n, total)}/{total} classes + {Object.keys(logs).length}/2 logs</span>}
      {!running && n > 0 && <button onClick={download} class="ml-3 px-3 py-1.5 rounded bg-accent text-panel text-[12px]">Download JSON</button>}
    </div>
  )
}

