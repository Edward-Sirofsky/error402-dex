// Runs on our own website only, and only passes messages between the page and the wallet. It keeps nothing and decides nothing:
// the wallet checks every message again, and asks its owner.
import { ONE, readToWallet, toPage, toWallet, type ToPage } from '../../../packages/pair/src/near';
const post = (id: string, say: ToPage) => window.postMessage(toPage(id, say), location.origin);
window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin) return; const m = readToWallet(e.data); if (!m) return;
  const lost = () => post(m.id, { do: 'no', n: m.say.do === 'ask' ? m.say.ask.n : ONE, say: '402 was updated or switched off. Reload this page and try again.' });
  try { if (m.say.do === 'here') post(m.id, { do: 'here', version: chrome.runtime.getManifest().version }); else chrome.runtime.sendMessage(toWallet(m.id, m.say)).then((say: ToPage | null) => { if (say) post(m.id, say); }, lost); } catch { lost(); }
});
chrome.runtime.onMessage.addListener((m: { ping?: true; id: string; say: ToPage }, _sender, respond) => { if (m.ping) respond(true); else post(m.id, m.say); });
post('', { do: 'here', version: chrome.runtime.getManifest().version });
