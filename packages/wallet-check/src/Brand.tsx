import React, { useId } from 'react';
import { WRITTEN } from './mark';
import cold from './logo/cold.webp'; import hot from './logo/hot.webp'; import zero from './logo/word.webp';

/** Light falling on the letters, so that they belong to the glass between them. */
export const Ink = ({ id }: { id: string }) => <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={WRITTEN.lit.from} y2={WRITTEN.lit.to}><stop className="g-ink-1"/><stop className="g-ink-2" offset=".45"/><stop className="g-ink-3" offset="1"/></linearGradient></defs>;
/** The logo in real glass. Its halves are two pictures, so they can slide past each other. */
export const GlassMark = () => <><img className="g-mark-cold" src={cold} alt="" draggable={false}/><img className="g-mark-hot" src={hot} alt="" draggable={false}/></>;
export function Brand() {
  const id = useId().replace(/[^\w-]/g, '');
  return <div className="g-logo" role="img" aria-label="error402"><svg className="g-wordmark" viewBox={`0 0 ${WRITTEN.width} ${WRITTEN.height}`} aria-hidden="true"><Ink id={id}/><path fill={`url(#${id})`} d={WRITTEN.letters}/><image href={zero} {...WRITTEN.zero}/></svg></div>;
}
