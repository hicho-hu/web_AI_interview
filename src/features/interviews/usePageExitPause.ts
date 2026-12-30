import { useEffect } from 'react';
import { useSession } from '../../stores/session';

/** Actual document exits (including refresh), after the browser's leave prompt. */
export function usePageExitPause(id: string, enabled: boolean) {
  useEffect(() => {
    const pause = () => {
      const token = useSession.getState().token;
      if (!enabled || !token) return;
      const base = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');
      void fetch(`${base}/interviews/${encodeURIComponent(id)}/pause`, {
        method: 'POST',
        keepalive: true,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => {});
    };
    window.addEventListener('pagehide', pause);
    return () => window.removeEventListener('pagehide', pause);
  }, [id, enabled]);
}
