import { tl } from '../i18n'

// T-u: SPA 404 — same design language as the shell (theme tokens, no assets, no deps).
// Motif: a lost node drifting at the edge of the mesh — constellation drawn in pure SVG,
// pulse via CSS keyframes injected once. Works in both themes since every color is a token.
export function NotFoundPage(props: { route: string }) {
  const nodes = [[60, 40], [180, 90], [300, 30], [120, 160], [260, 150], [370, 120], [30, 120]]
  const lost = [330, 185]
  const links = [[0, 1], [1, 2], [1, 3], [3, 4], [2, 5], [4, 5], [3, 6], [4, 1]]
  return (
    <div class="flex flex-col items-center justify-center py-16 text-center select-none">
      <style>{`@keyframes mc404 { 0%,100% { opacity:.35 } 50% { opacity:1 } } @keyframes mcdrift { 0%,100% { transform:translate(0,0) } 50% { transform:translate(6px,-9px) } }`}</style>
      <svg width="400" height="220" viewBox="0 0 400 220" class="max-w-full">
        {links.map(([a, b], i) => (
          <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="var(--line)" stroke-width="1" />
        ))}
        <line x1={nodes[5][0]} y1={nodes[5][1]} x2={lost[0]} y2={lost[1]} stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 5" opacity=".6">
          <animate attributeName="stroke-dashoffset" from="16" to="0" dur="2.5s" repeatCount="indefinite" />
        </line>
        {nodes.map(([x, y], i) => (
          <g key={'n' + i}>
            <circle cx={x} cy={y} r="7" fill="none" stroke="var(--line)" />
            <circle cx={x} cy={y} r="3" fill="var(--ink-dim)">
              <animate attributeName="opacity" values=".35;1;.35" dur={`${2.4 + (i % 4) * .7}s`} begin={`${i * .4}s`} repeatCount="indefinite" />
            </circle>
          </g>
        ))}
        <g style={{ animation: 'mcdrift 7s ease-in-out infinite' }}>
          <circle cx={lost[0]} cy={lost[1]} r="11" fill="none" stroke="var(--accent)" opacity=".5">
            <animate attributeName="r" values="8;15;8" dur="3.2s" repeatCount="indefinite" />
            <animate attributeName="opacity" values=".6;.08;.6" dur="3.2s" repeatCount="indefinite" />
          </circle>
          <circle cx={lost[0]} cy={lost[1]} r="4" fill="var(--accent-hi)" />
        </g>
      </svg>
      <div class="mt-2 text-[64px] leading-none font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
        4<span class="mx-1" style={{ color: 'var(--accent-hi)', animation: 'mc404 3.2s ease-in-out infinite' }}>0</span>4
      </div>
      <div class="mt-3 text-[14px] font-medium" style={{ color: 'var(--ink)' }}>{tl('404.title', 'This page drifted off the mesh')}</div>
      <div class="mt-1 text-[12.5px]" style={{ color: 'var(--ink-dim)' }}>
        {tl('404.body', 'Nothing is routed here. The node you were looking for may have been renamed, unlinked, or never joined.')}
      </div>
      <div class="mt-2 font-mono text-[11px] px-2.5 py-1 rounded border" style={{ color: 'var(--ink-dim)', borderColor: 'var(--line)', background: 'var(--raised)' }}>#{props.route}</div>
      <div class="mt-6 flex gap-2">
        <a href="#/dashboard" class="h-8 px-3.5 rounded-md border text-[12.5px] inline-flex items-center gap-1.5" style={{ borderColor: 'var(--accent)', color: 'var(--accent-hi)' }}>
          {tl('404.dashboard', 'Back to dashboard')}
        </a>
        <button onClick={() => history.back()} class="h-8 px-3.5 rounded-md border text-[12.5px]" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
          {tl('404.back', 'Go back')}
        </button>
      </div>
    </div>
  )
}
