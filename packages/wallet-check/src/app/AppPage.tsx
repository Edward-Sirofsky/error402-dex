// /app: where people get the 402 wallet for their phone. Android comes straight from this website, the iPhone version is still being made.
import { useEffect, useState } from 'react';
import { APP_PAGE, megabytes, readRelease, RELEASE_FILE, type Release } from '../../../pair/src/release';
import { Brand } from '../Brand';
import { Glow } from '../Glow';
import { lookClass, LookPicker, useLook, type Look } from '../look';
import { Qr } from '../Qr';
import { waitingGift } from '../../../pair/src/app-link';
import { GiftInApp, PhoneIcon } from './GetApp';
import './app.css';
import chartDark from './chart-dark.webp'; import chartLight from './chart-light.webp'; import chartEmber from './chart-ember.webp';
import startDark from './start-dark.webp'; import startLight from './start-light.webp'; import startEmber from './start-ember.webp';
const PICTURES: Record<Look, [string, string]> = { dark: [startDark, chartDark], light: [startLight, chartLight], ember: [startEmber, chartEmber] };

/** undefined while asking, null when there is nothing to download. */
export function useRelease(): Release | null | undefined {
  const [release, set] = useState<Release | null>();
  useEffect(() => { let gone = false; void fetch(RELEASE_FILE, { cache: 'no-cache', signal: AbortSignal.timeout(10_000) }).then(r => r.ok ? r.json() : null).then(readRelease).catch(() => null).then(r => { if (!gone) set(r); }); return () => { gone = true; }; }, []);
  return release;
}
export default function AppPage() {
  const [look, setLook] = useLook(), release = useRelease(), [front, back] = PICTURES[look], [gift] = useState(() => waitingGift(location.search));
  useEffect(() => { document.title = '402 | Your agentic wallet'; }, []);
  return <div id="glass402"><div className={`g-app sapphire${lookClass(look)}`} data-page="app"><Glow look={look}/>
    <header className="g-top"><a className="d-brand" href="/" aria-label="error402, open the website"><Brand/></a><div className="g-header-actions"><LookPicker look={look} onChange={setLook}/><a className="g-connect" href="/">Open error402</a></div></header>
    <main className="d-page">
      <div className="d-words">
        <h1>402 on your phone</h1>
        <p className="d-line">Bring the DEX experience to your mobile</p>
        <p className="d-lead">Your own wallet for error402. Swap, rip packs, send gifts and pay with a QR code. Only you hold the keys.</p>
        <div className="d-get-it">
          {release ? <a className="g-action d-main" href={release.file} download><PhoneIcon/><span>Download for Android<small>{`Version ${release.version}, ${megabytes(release.bytes)}`}</small></span></a> : <button className="g-action d-main" disabled><PhoneIcon/><span>{release === undefined ? 'Download for Android' : 'Android, coming soon'}</span></button>}
          <span className="g-secondary d-soon"><span>iPhone<small>Coming soon</small></span></span>
        </div>
        {gift && <div className="d-gift"><GiftInApp id={gift}>Installed? Open your gift</GiftInApp></div>}
        <section className="g-pool-panel d-how" aria-label="How to install 402">
          <div className="d-steps"><div><h2>Install it in a minute</h2><ol><li>Download it and open the file.</li><li>Your phone asks once if your browser may install apps. Allow it.</li><li>Press Install, then open 402.</li></ol></div>
          <figure className="d-code"><div><Qr text={location.origin + APP_PAGE} label="QR code with the address of this page"/></div><figcaption>On a computer? Scan this with your phone.</figcaption></figure></div>
          <p className="d-safe"><strong>Only get 402 from this page.</strong> We never ask for your 12 words. This is an open beta for Android 8 or newer, so start with a small amount.</p>
          {release && <details className="d-check"><summary>Check the file yourself</summary><p>SHA-256 of {release.file.slice(5)}</p><code>{release.sha256}</code></details>}
        </section>
      </div>
      <div className="d-phones" aria-hidden="true"><div className="d-phone d-back"><img src={back} alt="" width="780" height="1756"/></div><div className="d-phone d-front"><img src={front} alt="" width="780" height="1756"/></div></div>
    </main>
    <footer className="g-footer"><span>402 wallet</span><a href="/">Open error402</a><span>error402 never holds your coins</span></footer>
  </div></div>;
}
