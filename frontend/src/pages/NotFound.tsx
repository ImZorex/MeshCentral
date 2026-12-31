import { tl } from '../i18n'

// T-u revision (Lawrence, 2026-12-31): constellation -> animated dot GRID.
// Contrast law: every visible dot rides --accent-hi (brand blue reads on both
// canvases; --ink-dim was invisible in dark). A diagonal opacity+radii wave
// propagates across the grid (staggered begin = pure SMIL, no JS); the lost
// node drifts at the edge, tethered to the nearest grid point.
export function NotFoundPage(props: { route: string }) {
  const cols = 9, rows = 5, gx = 44, gy = 36, ox = 38, oy = 26
  const cell = (c: number, r: number) => [ox + c * gx, oy + r * gy]
  const lost = [352, 196]
  const nearest = cell(cols - 2, rows - 2)
  const wave = 2.8
  const dots = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [x, y] = cell(c, r)
    dots.push(
      <circle key={`${c}-${r}`} cx={x} cy={y} r="3" fill="var(--color-accent-hi)" opacity=".9">
        <animate attributeName="opacity" values=".6;1;.6" dur={`${wave}s`} begin={`${((c + r) * (wave / (cols + rows))).toFixed(2)}s`} repeatCount="indefinite" />
        <animate attributeName="r" values="2.6;4;2.6" dur={`${wave}s`} begin={`${((c + r) * (wave / (cols + rows))).toFixed(2)}s`} repeatCount="indefinite" />
      </circle>
    )
  }
  return (
    <div class="flex flex-col items-center justify-center py-16 text-center select-none">
      <style>{`@keyframes mc404 { 0%,100% { opacity:.35 } 50% { opacity:1 } } @keyframes mcdrift { 0%,100% { transform:translate(0,0) } 50% { transform:translate(6px,-9px) } }`}</style>
      <svg width="400" height="220" viewBox="0 0 400 220" class="max-w-full">
        {dots}
        <line x1={nearest[0]} y1={nearest[1]} x2={lost[0]} y2={lost[1]} stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 5" opacity=".65">
          <animate attributeName="stroke-dashoffset" from="16" to="0" dur="2.5s" repeatCount="indefinite" />
        </line>
        <g style={{ animation: 'mcdrift 7s ease-in-out infinite' }}>
          <circle cx={lost[0]} cy={lost[1]} r="11" fill="none" stroke="var(--accent)" opacity=".5">
            <animate attributeName="r" values="8;15;8" dur="3.2s" repeatCount="indefinite" />
            <animate attributeName="opacity" values=".6;.08;.6" dur="3.2s" repeatCount="indefinite" />
          </circle>
          <circle cx={lost[0]} cy={lost[1]} r="4" fill="var(--color-accent-hi)" />
        </g>
      </svg>
      <div class="mt-2 text-[64px] leading-none font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
        4<span class="mx-1" style={{ color: 'var(--color-accent-hi)', animation: 'mc404 3.2s ease-in-out infinite' }}>0</span>4
      </div>
      <div class="mt-3 text-[14px] font-medium" style={{ color: 'var(--ink)' }}>{tl('404.title', 'This page drifted off the mesh')}</div>
      <div class="mt-1 text-[12.5px]" style={{ color: 'var(--ink-dim)' }}>
        {tl('404.body', 'Nothing is routed here. The node you were looking for may have been renamed, unlinked, or never joined.')}
      </div>
      <div class="mt-2 font-mono text-[11px] px-2.5 py-1 rounded border" style={{ color: 'var(--ink-dim)', borderColor: 'var(--line)', background: 'var(--raised)' }}>#{props.route}</div>
      <div class="mt-6 flex gap-2">
        <a href="#/dashboard" class="h-8 px-3.5 rounded-md border text-[12.5px] inline-flex items-center gap-1.5" style={{ borderColor: 'var(--accent)', color: 'var(--color-accent-hi)' }}>
          {tl('404.dashboard', 'Back to dashboard')}
        </a>
        <button onClick={() => history.back()} class="h-8 px-3.5 rounded-md border text-[12.5px]" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
          {tl('404.back', 'Go back')}
        </button>
      </div>
    </div>
  )
}
