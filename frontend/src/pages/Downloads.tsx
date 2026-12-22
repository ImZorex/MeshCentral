import { Download } from 'lucide-preact'
import type { McGroup } from './Groups'

const LINKS: [string, string][] = [
  ['Windows agent (64-bit)', '/meshagents?id=4'],
  ['Windows agent (32-bit)', '/meshagents?id=3'],
  ['Windows agent (ARM64)', '/meshagents?id=43'],
  ['Linux agent (x64)', '/meshagents?id=6'],
  ['macOS agent', '/meshagents?id=14'],
  ['MeshCmd (Win64)', '/meshagents?meshcmd=4'],
  ['MeshCmd (Linux64)', '/meshagents?meshcmd=18'],
]

export function DownloadsPage(props: { groups: McGroup[] }) {
  return (
    <div class="grid md:grid-cols-2 gap-[var(--gap)] items-start max-w-3xl">
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-2 flex items-center gap-1.5"><Download size={13} /> Agents & tools</div>
        {LINKS.map(([label, href]) => (
          <a key={label} href={href} class="flex justify-between py-1 text-[13px] border-b border-line/40 last:border-0 hover:text-accent-hi">
            <span>{label}</span><span class="text-ink-dim font-mono text-[11px]">{href}</span>
          </a>
        ))}
      </div>
      <div class="rounded-card border border-line bg-surface p-[var(--pad-card)]">
        <div class="text-[11px] uppercase tracking-wide text-ink-dim mb-2">Group connect settings (.msh)</div>
        {props.groups.map(g => (
          <a key={g.id} href={'/meshsettings?id=' + g.id.split('/')[2]} class="flex justify-between py-1 text-[13px] border-b border-line/40 last:border-0 hover:text-accent-hi">
            <span>{g.name}</span><span class="text-ink-dim font-mono text-[11px]">meshsettings</span>
          </a>
        ))}
        <p class="text-[12px] text-ink-dim mt-3 leading-relaxed">
          Run the agent next to a downloaded <code class="font-mono">meshagent.msh</code>; for Intel AMT enrollment use
          <code class="font-mono"> meshcmd amtconfig --url wss://&lt;server&gt;/apf.ashx --id &lt;group-id-tail&gt;</code>.
        </p>
      </div>
    </div>
  )
}
