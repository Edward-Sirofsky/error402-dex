import React, { useEffect, useId, useRef, useState } from 'react';
import { useAnswered, useLive } from './live/switch';
import { networks, type NetworkId } from './network';

const all = Object.keys(networks) as NetworkId[];
/** Plain one-colour signs, drawn here: linked rings for zkSYS, slanted bars for Solana, a split peak for Avalanche. */
export function ChainIcon({ family }: { family: string }) {
  return <svg className="n-icon" viewBox="0 0 24 24" aria-hidden="true">{family === 'solana'
    ? <path d="M7.4 5.5h11.2L16.3 8H5.1zM5.1 10.75h11.2L18.6 13.25H7.4zM7.4 16h11.2L16.3 18.5H5.1z" fill="currentColor"/>
    : family === 'avalanche' ? <path d="M11 4.6c.5-.9 1.5-.9 2 0l1.2 2.1c.3.6.3 1.2 0 1.8L9.3 17.4c-.4.7-.9 1-1.7 1H4.7c-1 0-1.5-.8-1-1.700zM15.300 12.500c.5-.9 1.400-.9 1.900 0l2.800 4.700c.5.9 0 1.700-1 1.700h-5.500c-1 0-1.500-.8-1-1.700z" fill="currentColor"/>
    : <g fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9.2" cy="12" r="4.4"/><circle cx="14.8" cy="12" r="4.4"/></g>}</svg>;
}

export function NetworkSelector({ network, onChange, disabled = false }: {
  network: NetworkId; onChange: (network: NetworkId) => void; disabled?: boolean;
}) {
  // The test network for packs is only listed where test packs can be bought.
  const live = useLive(), answered = useAnswered(), ids = all.filter(id => id !== 'solana-devnet' || id === network || live.packs.devnet || import.meta.env.DEV);
  const [open, setOpen] = useState(false), [at, setAt] = useState(ids.indexOf(network)), id = useId();
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null);
  const current = networks[network], waits = (id: NetworkId) => !answered && 'chain' in networks[id], badge = (id: NetworkId) => { const n = networks[id]; return 'chain' in n && answered && !live.swaps[n.chain] ? live.barred && n.chain === 'avalanche' ? 'Not here' : 'Soon' : n.badge; };
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside); return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const show = () => { setAt(ids.indexOf(network)); setOpen(true); };
  const hide = () => { setOpen(false); button.current?.focus({ preventScroll: true }); };
  const choose = (next: NetworkId) => { hide(); if (!disabled && next !== network) onChange(next); };
  const keys = (event: React.KeyboardEvent) => {
    const to = { ArrowDown: Math.min(ids.length - 1, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: ids.length - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); setAt(to); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(ids[at]); }
    else if (event.key === 'Escape') { event.preventDefault(); hide(); }
    else if (event.key === 'Tab') setOpen(false);
  };
  return <div className="g-network" ref={box}>
    <button ref={button} type="button" className="n-button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`Network: ${current.name}${waits(network) ? '' : `, ${badge(network)}`}`}
      title={disabled ? 'Resolve the current wallet request before changing networks.' : undefined} onClick={() => open ? hide() : show()} onKeyDown={event => { if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); show(); } }}>
      <ChainIcon family={current.family}/><span className="n-name">{current.name}</span><span className="n-badge" data-waits={waits(network)}>{badge(network)}</span>
      <svg className="n-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
    {open && <div className="n-menu"><p>Network</p>
      <ul ref={list} role="listbox" tabIndex={-1} aria-label="Network" aria-activedescendant={`${id}-${ids[at]}`} onKeyDown={keys}>
        {ids.map((key, i) => { const option = networks[key]; return <li key={key} id={`${id}-${key}`} role="option" aria-selected={key === network} data-at={i === at} onPointerMove={() => setAt(i)} onClick={() => choose(key)}>
          <ChainIcon family={option.family}/><span><strong>{option.name}</strong><small>{option.about}</small></span><span className="n-badge" data-waits={waits(key)}>{badge(key)}</span></li>; })}
      </ul><small className="n-note">Balances and transactions stay on their own network.</small></div>}
  </div>;
}
