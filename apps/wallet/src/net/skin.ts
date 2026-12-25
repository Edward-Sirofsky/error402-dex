// Packs, battles, gifts and agents are pages of our own website, shown inside the app. This is what is told to such a page:
// leave away the header and footer, use the app's look, and say when something fills the whole screen. The page never gets
// anything of the wallet except the two public addresses, and those only for the count towards the Ember look.
import type { Look } from '../state/session';
import { PAGE_FEELINGS } from '../ui/beats';
export type Dress = { site: string; look: Look; /** Room for the menu that floats above the page. */ bottom: number; /** Room for the status bar when the page fills the screen. */ top: number; ember: boolean; wallets: string[]; page: { bg: string } };
export type Said = { do: 'full'; on: boolean } | { do: 'copy'; text: string } | { do: 'share'; text: string } | { do: 'ready' } | { do: 'feel'; kind: string };
const safe = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '');
/** Runs in the page before its own code. It is a complete program, because the page cannot see the app's code. */
export const dress = (d: Dress): string => `(function(d){
if(window.top!==window||location.origin!==d.site||window.__402)return;window.__402=1;
var tell=function(x){try{window.ReactNativeWebView.postMessage(JSON.stringify(x))}catch(e){}};
var put=function(k,v){try{localStorage.setItem(k,v)}catch(e){}};
put('error402-look',d.look);if(d.ember)put('error402-ember','open');
if(d.wallets.length){var had=[];try{had=JSON.parse(localStorage.getItem('error402-spenders')||'[]')}catch(e){}if(!Array.isArray(had))had=[];put('error402-spenders',JSON.stringify(had.filter(function(w){return d.wallets.indexOf(w)<0}).concat(d.wallets).slice(-10)))}
window.__402look=function(look,bg){put('error402-look',look);document.documentElement.style.setProperty('--app-bg',bg);window.dispatchEvent(new StorageEvent('storage',{key:'error402-look',newValue:look}))};
window.__402go=function(place){var n=0,go=function(){var all=document.querySelectorAll('.g-nav button'),i;for(i=0;i<all.length;i++)if(all[i].textContent.toLowerCase().indexOf(place)===0){if(all[i].className.indexOf('chosen')<0){all[i].click();window.scrollTo(0,0)}return}if(n++<100)setTimeout(go,100)};go()};
var style=function(){var s=document.createElement('style');s.textContent='#glass402 .g-top,#glass402 .g-eyebrow,#glass402 .g-footer{display:none!important}#glass402#glass402 .g-app{padding-top:6px!important;padding-bottom:'+d.bottom+'px!important;border-radius:0!important;min-height:100vh}#glass402#glass402 .k-buy{bottom:'+(d.bottom-24)+'px}#glass402#glass402 :is(.k-corner,.k-place){top:'+(d.top+12)+'px}#glass402#glass402 :is(.m-veil,.f-over,.f-share){padding-top:'+(d.top+14)+'px}#glass402#glass402 .k-tally{padding-top:'+(d.top+62)+'px}#glass402#glass402 .b-seats{top:'+(d.top+62)+'px}html,body{background:var(--app-bg)!important;overscroll-behavior:none;-webkit-tap-highlight-color:transparent}body::before{content:"";position:fixed;z-index:30;left:0;right:0;top:0;height:16px;pointer-events:none;background:linear-gradient(var(--app-bg),transparent)}';document.documentElement.appendChild(s);document.documentElement.style.setProperty('--app-bg',d.page.bg)};
if(document.documentElement)style();else new MutationObserver(function(_,o){if(document.documentElement){o.disconnect();style()}}).observe(document,{childList:true});
try{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:function(t){tell({do:'copy',text:String(t).slice(0,2000)});return Promise.resolve()}}});navigator.share=function(x){tell({do:'share',text:[x&&x.text,x&&x.url].filter(Boolean).join(' ').slice(0,2000)});return Promise.resolve()}}catch(e){}
document.addEventListener('click',function(e){var b=e.isTrusted&&e.target&&e.target.closest&&e.target.closest('button,a,[role=tab],[role=switch]');if(b&&!b.disabled)tell({do:'feel',kind:'key'})},true);
var full=false,look=function(){var on=!!document.querySelector('.k-opening,.m-veil,[role=dialog][aria-modal=true]');if(on!==full){full=on;tell({do:'full',on:on})}};
var watch=function(){new MutationObserver(look).observe(document.body,{childList:true,subtree:true});look();tell({do:'ready'})};
if(document.body)watch();else document.addEventListener('DOMContentLoaded',watch);
})(${safe(d)});true;`;
export const redress = (look: Look, bg: string): string => `window.__402look&&window.__402look(${safe(look)},${safe(bg)});true;`;
export const turnTo = (place: 'packs' | 'agents'): string => `window.__402go&&window.__402go(${safe(place)});true;`;
export function readSaid(text: string): Said | null {
  let v: Record<string, unknown> | null; try { v = JSON.parse(text) as Record<string, unknown> | null; } catch { return null; } if (!v || typeof v !== 'object') return null;
  if (v.do === 'ready') return { do: 'ready' }; if (v.do === 'full') return { do: 'full', on: v.on === true }; if (v.do === 'feel') return typeof v.kind === 'string' && PAGE_FEELINGS.includes(v.kind) ? { do: 'feel', kind: v.kind } : null; return (v.do === 'copy' || v.do === 'share') && typeof v.text === 'string' && v.text.length > 0 && v.text.length <= 2000 ? { do: v.do, text: v.text } : null;
}
/** What may open inside the app. Everything else goes to the phone's browser, or nowhere. */
export function route(url: string, site: string): 'here' | 'browser' | 'nowhere' { let u: URL; try { u = new URL(url); } catch { return 'nowhere'; } return u.origin === site && !u.username ? 'here' : url === 'about:blank' ? 'here' : u.protocol === 'https:' && !u.username ? 'browser' : 'nowhere'; }
/** The phone's back button. The website closes its windows with Escape, and only the window on top may hear it. */
export const GO_BACK = `(function(){var all=document.querySelectorAll('[role="dialog"]:not([inert])'),top=all[all.length-1]||document.activeElement||document.body;top.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))})();true;`;
