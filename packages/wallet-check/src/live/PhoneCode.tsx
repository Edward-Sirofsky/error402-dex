// The code that connects the 402 wallet on a phone to this page.
import { useEffect, useRef } from 'react';
import { APP_PAGE } from '../../../pair/src/release';
import { Qr } from '../Qr';
import { NEAR_NAME } from './near';
import { phone, PHONE_ICON, PHONE_NAME, usePhone } from './phone';
import './phone.css';
export function PhoneCode({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const s = usePhone(), done = useRef(onDone); done.current = onDone;
  useEffect(() => { void phone().show(); return () => phone().hide(); }, []);
  useEffect(() => { if (s.at === 'on') done.current(); }, [s.at]);
  return <div className="p-code">{s.at === 'off' && s.problem ? <><p className="m-error" role="alert">{s.problem}</p><button className="g-secondary" onClick={() => void phone().show()}>Try again</button></>
    : <><div className="p-frame" aria-busy={s.at !== 'code'}>{s.at === 'code' && <><Qr text={s.link} label="QR code to connect the 402 app"/><img src={PHONE_ICON} alt="" width="46" height="46"/></>}</div>
      <p className="p-how"><strong>Scan this with 402</strong>Open the app, press Scan and point it at this code. Keep the app open while you trade here.</p>{s.at === 'code' && <a className="g-secondary p-app" href={s.app}>Open 402 on this phone</a>}<p className="p-none">No app yet? <a href={APP_PAGE} target="_blank" rel="noopener">Get 402</a></p></>}
    <button className="p-back" onClick={onBack}>Use another wallet</button></div>;
}
/** The same wallet as an extension of this browser, once it is there. */
export const NearChoice = ({ onClick, disabled, busy }: { onClick: () => void; disabled?: boolean; busy?: boolean }) => <button type="button" className="p-choice" disabled={disabled} onClick={onClick}><img src={PHONE_ICON} alt="" width="40" height="40"/><span><strong>{NEAR_NAME}</strong><small>{busy ? 'Confirm in 402…' : 'Found in this browser'}</small></span></button>;
export const PhoneChoice = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => <button type="button" className="p-choice" disabled={disabled} onClick={onClick}><img src={PHONE_ICON} alt="" width="40" height="40"/><span><strong>{PHONE_NAME}</strong><small>Scan a code with the 402 app</small></span></button>;
