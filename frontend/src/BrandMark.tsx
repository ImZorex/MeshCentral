// MeshCentral brand mark — Lucide-grammar vector (24x24 grid, 2px round strokes).
// Inherits color via currentColor, so theme tokens (accent-hi etc.) apply directly.
// Keep geometry in sync with public/favicon.svg.
export default function BrandMark(props: { size?: number; class?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={props.size ?? 20}
      height={props.size ?? 20}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={props.class}
      aria-label="MeshCentral Next"
    >
      <path d="M12.00 7.80L12.00 6.90" />
      <path d="M15.64 14.10L16.42 14.55" />
      <path d="M8.36 14.10L7.58 14.55" />
      <circle cx="12" cy="12" r="3.2" />
      <circle cx="12.00" cy="4.20" r="1.7" />
      <circle cx="18.75" cy="15.90" r="1.7" />
      <circle cx="5.25" cy="15.90" r="1.7" />
    </svg>
  )
}
