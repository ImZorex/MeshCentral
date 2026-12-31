// Version-staleness guard: long-lived SPA tabs silently run an old bundle
// after the server is upgraded (Lawrence's field pain). We periodically ask
// the server which bundle index page it is serving right now and compare it
// to the one this page is running.
import { useEffect, useRef, useState } from 'preact/hooks';

// Parse our own bundle's filename (Vite hashed chunk) and the server's.
function ownBundleName(): string | null {
  const m = /index-[A-Za-z0-9_-]+\.js/.exec((document.currentScript as HTMLScriptElement | null)?.src || import.meta.url || '');
  if (m) return m[0];
  const tag = Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src') || '').join(' ');
  const m2 = /index-[A-Za-z0-9_-]+\.js/.exec(tag);
  return m2 ? m2[0] : null;
}

export function useStaleBundle(enabled: boolean): { stale: boolean; check: () => void } {
  const [stale, setStale] = useState(false);
  const own = useRef<string | null>(null);
  const checking = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    own.current = ownBundleName();
    if (own.current == null) return; // dev server, no hashed bundle: nothing to compare
    const check = async () => {
      if (checking.current) return;
      checking.current = true;
      try {
        const r = await fetch('/m/index.html', { cache: 'no-store' });
        if (!r.ok) return;
        const html = await r.text();
        const m = /index-[A-Za-z0-9_-]+\.js/.exec(html);
        if (m && own.current != null && m[0] !== own.current) setStale(true);
      } catch { /* offline or transient: stay silent, next poll retries */ }
      checking.current = false;
    };
    check();
    const timer = setInterval(check, 30000);
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [enabled]);

  return { stale, check: () => { void 0 } };
}
