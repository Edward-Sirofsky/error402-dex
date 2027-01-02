import React, { useId } from 'react';
import { WORDMARK } from './mark';
import cold from './logo/cold.webp'; import hot from './logo/hot.webp';

/** The two halves as small drawn glass: light from above and a bright rim. For places where the real glass would turn to mud. */
export function Halves({ paths, as = ['g-mark-cold', 'g-mark-hot'] }: { paths: { cold: string; hot: string }; as?: [string, string] }) {
  const id = useId().replace(/[^\w-]/g, '');
  return <><defs>
    <linearGradient id={`${id}c`} x1="0" y1="0" x2=".62" y2="1"><stop className="g-cold-1"/><stop className="g-cold-2" offset=".42"/><stop className="g-cold-3" offset="1"/></linearGradient>
    <linearGradient id={`${id}h`} x1="1" y1="1" x2=".38" y2="0"><stop className="g-hot-1"/><stop className="g-hot-2" offset=".42"/><stop className="g-hot-3" offset="1"/></linearGradient>
    <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff" stopOpacity=".8"/><stop offset=".5" stopColor="#fff" stopOpacity=".1"/><stop offset="1" stopColor="#fff" stopOpacity=".62"/></linearGradient>
    <clipPath id={`${id}a`}><path d={paths.cold}/></clipPath><clipPath id={`${id}b`}><path d={paths.hot}/></clipPath>
  </defs>
  <g className={as[0]}><path fill={`url(#${id}c)`} d={paths.cold}/><path fill="none" stroke={`url(#${id}r)`} strokeWidth=".62" clipPath={`url(#${id}a)`} d={paths.cold}/></g>
  <g className={as[1]}><path fill={`url(#${id}h)`} d={paths.hot}/><path fill="none" stroke={`url(#${id}r)`} strokeWidth=".62" clipPath={`url(#${id}b)`} d={paths.hot}/></g></>;
}
/** The logo in real glass. Its halves are two pictures, so they can slide past each other. */
export const GlassMark = () => <><img className="g-mark-cold" src={cold} alt="" draggable={false}/><img className="g-mark-hot" src={hot} alt="" draggable={false}/></>;
export function Brand() {
  return <div className="g-logo" role="img" aria-label="error402"><svg className="g-wordmark" viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} aria-hidden="true"><path fill="currentColor" d={WORDMARK.letters}/><Halves paths={WORDMARK}/></svg></div>;
}
