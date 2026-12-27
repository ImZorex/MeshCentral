// Shared form UI for the SPA — the single source for the "Settings house style".
// pages/Settings.tsx is the reference design; Profile/Users etc. import from here
// so card width rhythm, field height (h-8, density-independent) and button size
// cannot drift per-page again.
export const inp = 'h-8 px-2.5 rounded-md bg-raised border border-line text-[13px] text-ink focus:outline-none focus:border-accent disabled:opacity-50'
export const btn = 'h-8 px-3 rounded-md bg-accent hover:bg-accent-hi disabled:opacity-40 text-white text-[12px] font-medium flex items-center gap-1'
export const btnGhost = 'h-8 px-3 rounded-md border border-line text-[12px] hover:bg-hover flex items-center gap-1'

export function Card(p: { title: string; icon?: any; children: any }) {
  return (
    <div class="rounded-card border border-line bg-surface">
      <div class="px-4 py-2.5 border-b border-line font-medium text-[13px] flex items-center gap-2">{p.icon}{p.title}</div>
      <div class="p-4">{p.children}</div>
    </div>
  )
}
export function Field(p: { label: any; children: any }) {
  return <label class="grid gap-1 text-[12px] text-ink-dim">{p.label}{p.children}</label>
}
