// T-y — animated login-card brand lockup (SVG lane's intro, inlined; never <img>: SMIL must run).
// Source: mc-logo-anim/meshcentral-next-animated-2x.svg, adopted per spec:
//  • baked background rect (#111518) STRIPPED — the lockup inherits app theme colors instead
//  • mark geometry = exact BrandMark.tsx set, re-laid-out translate(65,62) scale(4.58) (verified identical)
//  • one-shot SMIL, every animate fill="freeze" (freezes at rest; never loops — remount replays,
//    which is exactly what the login card's mount lifecycle gives us: one intro per visit)
//  • wordmark uses the app's Inter stack so the BUILT bundle renders it identically (no path conversion)
// Outline phase wipes L->R (0.1-2.0s) with the mark drawing on circle by circle, then the solid
// fill floods in behind it (1.8-3.3s). Theme: strokes/fills ride currentColor + token classes.
export default function BrandLockup(p: { class?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 66 720 90" class={'w-full text-accent-hi ' + (p.class ?? '')} role="img" aria-label="MeshCentral Next">
      <defs>
        <clipPath id="mcWipeA"><rect x="0" y="0" width="0" height="232">
          <animate attributeName="width" from="0" to="720" dur="1.9s" begin="0.1s" fill="freeze" calcMode="spline" keySplines="0.25 0.1 0.25 1" /></rect></clipPath>
        <clipPath id="mcWipeB"><rect x="0" y="0" width="0" height="232">
          <animate attributeName="width" from="0" to="720" dur="1.5s" begin="1.8s" fill="freeze" calcMode="spline" keySplines="0.25 0.1 0.25 1" /></rect></clipPath>
      </defs>
      <g clipPath="url(#mcWipeA)">
        <g transform="translate(65,62) scale(4.58)" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3.2" strokeDasharray="20.2" strokeDashoffset="20.2">
            <animate attributeName="stroke-dashoffset" to="0" dur="1s" begin="0.2s" fill="freeze" calcMode="spline" keySplines="0.4 0 0.2 1" /></circle>
          <circle cx="12" cy="4.2" r="1.7" strokeDasharray="10.7" strokeDashoffset="10.7">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.7s" begin="0.6s" fill="freeze" /></circle>
          <circle cx="18.75" cy="15.9" r="1.7" strokeDasharray="10.7" strokeDashoffset="10.7">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.7s" begin="0.9s" fill="freeze" /></circle>
          <circle cx="5.25" cy="15.9" r="1.7" strokeDasharray="10.7" strokeDashoffset="10.7">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.7s" begin="1.16s" fill="freeze" /></circle>
          <path d="M12 7.8L12 6.9" strokeDasharray="1.6" strokeDashoffset="1.6">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.3s" begin="1.32s" fill="freeze" /></path>
          <path d="M15.64 14.1L16.42 14.55" strokeDasharray="1.6" strokeDashoffset="1.6">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.3s" begin="1.4s" fill="freeze" /></path>
          <path d="M8.36 14.1L7.58 14.55" strokeDasharray="1.6" strokeDashoffset="1.6">
            <animate attributeName="stroke-dashoffset" to="0" dur="0.3s" begin="1.48s" fill="freeze" /></path>
        </g>
        <text x="200" y="128" fontFamily="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif" fontSize="52" fontWeight="700" letterSpacing="0.5" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.1">MeshCentral Next</text>
      </g>
      <g clipPath="url(#mcWipeB)">
        <g transform="translate(65,62) scale(4.58)" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3.2" /><circle cx="12" cy="4.2" r="1.7" />
          <circle cx="18.75" cy="15.9" r="1.7" /><circle cx="5.25" cy="15.9" r="1.7" />
          <path d="M12 7.8L12 6.9" /><path d="M15.64 14.1L16.42 14.55" /><path d="M8.36 14.1L7.58 14.55" />
        </g>
        <text x="200" y="128" fontFamily="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif" fontSize="52" fontWeight="700" letterSpacing="0.5" fill="currentColor" className="text-ink">Mesh<tspan className="text-accent-hi" fill="currentColor">Central Next</tspan></text>
      </g>
    </svg>
  )
}
