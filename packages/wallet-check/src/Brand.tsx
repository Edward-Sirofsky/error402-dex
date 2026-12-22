import React from 'react';
import { WORDMARK } from './mark';
export function Brand() {
  return <div className="g-logo" role="img" aria-label="error402"><svg className="g-wordmark" viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} aria-hidden="true"><path fill="currentColor" d={WORDMARK.letters}/><path className="g-mark-cold" d={WORDMARK.cold}/><path className="g-mark-hot" d={WORDMARK.hot}/></svg></div>;
}
