// https://…/#agents opens the Agents page on whichever network is open. Agents give this link when something needs a yes.
// The zkSYS page reads it together with its trade links.
import { useEffect, useRef } from 'react';
export function useAgentsLink(open: () => void) {
  const latest = useRef(open); latest.current = open;
  useEffect(() => { const arrive = () => { if (location.hash !== '#agents') return; history.replaceState(null, '', location.pathname); latest.current(); }; arrive(); window.addEventListener('hashchange', arrive); return () => window.removeEventListener('hashchange', arrive); }, []);
}
