import { useEffect, useState } from 'preact/hooks'
import { ConfirmCard } from './pages/Devices'

// T-g: one in-app confirm modal for every destructive action (never window.confirm).
type Req = { title: string; body: string; danger?: boolean; yesLabel?: string; resolve: (ok: boolean) => void }
let ask: ((r: Req) => void) | null = null

export function askConfirm(opts: { title: string; body: string; danger?: boolean; yesLabel?: string }): Promise<boolean> {
  return new Promise<boolean>(res => { if (ask == null) res(false); else ask({ ...opts, resolve: res }) })
}

export function ConfirmHost() {
  const [req, setReq] = useState<Req | null>(null)
  useEffect(() => { ask = (r) => setReq(r); return () => { ask = null } }, [])
  if (req == null) return null
  return <ConfirmCard title={req.title} body={req.body} danger={req.danger} yesLabel={req.yesLabel}
    onYes={() => { req.resolve(true); setReq(null) }} onNo={() => { req.resolve(false); setReq(null) }} />
}
