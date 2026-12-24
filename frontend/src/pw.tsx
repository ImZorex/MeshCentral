import { useState } from 'preact/hooks'
import { Eye, EyeOff } from 'lucide-preact'

// Password input with reveal/hide toggle. Drop-in inside an existing <label> wrapper.
export function PwInput(props: {
  value: string
  setValue: (v: string) => void
  autocomplete?: string
  placeholder?: string
  cls?: string
  onEnter?: () => void
  autofocus?: boolean
}) {
  const [show, setShow] = useState(false)
  const base = (props.cls ?? 'h-[var(--input-h)] px-2 pr-8 rounded-md bg-raised border border-line text-[13px] text-ink') + (/\bw-full\b|\bw-\d/.test(props.cls ?? '') ? '' : ' w-full')
  return (
    <span class="relative block">
      <input
        type={show ? ('text' as unknown as 'password') : 'password'}
        autocomplete={props.autocomplete ?? 'current-password'}
        placeholder={props.placeholder}
        class={base}
        value={props.value}
        autofocus={props.autofocus}
        onInput={(e) => props.setValue((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && props.onEnter) props.onEnter() }}
      />
      <button
        type="button"
        tabindex={-1}
        title={show ? 'Hide password' : 'Show password'}
        onClick={() => setShow(!show)}
        class="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-hover text-ink-dim"
      >
        {show ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </span>
  )
}
