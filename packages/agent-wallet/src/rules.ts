// The rules every agent action has to pass. They run on the server and look only at the wallet's own record, never at what
// the agent says about itself, so a confused or tricked agent meets the same limits as a careful one.
import { sellBack, drawPulls } from '../../packs/src/demo.js';
import type { Pack, Pull } from '../../packs/src/types.js';
import { COINS, coinAmount, priceOf, UNIT, type Coin, type Prices } from './coins.js';
import { looksSecret, readAddress, shortAddress } from './address.js';
import { ASK_MS, DAY_STOPS, MAX_AGENTS, MAX_ASKS, MAX_SAVED, PACK_STOPS, START_CENTS, Refusal, TRADE_STOPS, usd, WAIT_MS, type Activity, type Ask, type HeldCard, type Limits, type Saved, type WalletDoc, type WalletView } from './types.js';

export { Refusal };
/** Possible, but over a limit. The service turns this into a question for the owner. */
export class OverLimit extends Refusal { constructor(readonly ask: Pick<Ask, 'text' | 'why' | 'needs' | 'wanted'>) { super(`${ask.why}.`); } }
const DAY_MS = 86_400_000, OFFER_MS = 72 * 3_600_000, MAX_CARDS = 200, MAX_TRADES = 50;
/** A few coins to start with, so that the first "swap my AVAX" has something to swap. */
export const START_COINS: WalletDoc['coins'] = { AVAX: 40 * UNIT, SOL: 5 * UNIT };
const plain = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ');
const same = (a: string, b: string) => plain(a).toLowerCase() === plain(b).toLowerCase();

export const emptyWallet = (owner: string, now: number): WalletDoc => ({ v: 1, owner: owner.toLowerCase(), made: now, count: 0, balance: START_CENTS, paused: false, limits: { perPack: 100, perTrade: 500, perDay: 500 }, spends: [], coins: { ...START_COINS }, trades: [], saved: [], cards: [], agents: [], activity: [], lastSale: null, done: [], asks: [] });
/** Wallets from before coins existed get what a new one starts with. */
export function readDoc(text: string): WalletDoc { const doc = JSON.parse(text) as WalletDoc; doc.coins ??= { ...START_COINS }; doc.trades ??= []; doc.limits.perTrade ??= 500; doc.asks ??= []; return doc; }
export const spentToday = (doc: WalletDoc, now: number) => doc.spends.filter(s => s.at > now - DAY_MS).reduce((sum, s) => sum + s.amount, 0);
export function note(doc: WalletDoc, entry: Omit<Activity, 'id'>) { doc.activity.unshift({ id: ++doc.count, ...entry }); doc.activity.length = Math.min(doc.activity.length, 60); }
const worth = (prices: Prices | null, coin: Coin, units: number) => prices?.[coin] ? Math.floor(units / UNIT * prices[coin]! * 100) : null;
const coinsOf = (doc: WalletDoc, prices: Prices | null) => (Object.entries(doc.coins) as [Coin, number][]).filter(([, units]) => units > 0).map(([coin, units]) => ({ coin, units, worth: worth(prices, coin, units) })).sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0));
export const view = (doc: WalletDoc, now: number, prices: Prices | null): WalletView => ({ owner: doc.owner, balance: doc.balance, paused: doc.paused, limits: doc.limits, saved: doc.saved, cards: doc.cards, agents: doc.agents, activity: doc.activity, spentToday: spentToday(doc, now), now, asks: waiting(doc, now).map(a => ({ id: a.id, by: a.by, until: a.until, text: a.text, why: a.why, raise: raised(doc.limits, a.needs) })), coins: coinsOf(doc, prices) });

const cardAnswer = (card: HeldCard) => ({ card: card.id, name: card.name, grade: card.grade || 'not listed', rarity: card.tier, worth: usd(card.value), sellBackOffer: usd(card.offer) });
const awake = (doc: WalletDoc) => { if (doc.paused) throw new Refusal('This agent wallet is paused. Only its owner can switch it back on, on the Agents page.'); };

// ---- Asking the owner ----
const waiting = (doc: WalletDoc, now: number) => doc.asks.filter(a => a.state === 'waiting' && a.until > now);
function raised(limits: Limits, needs: Partial<Limits>): Limits | null {
  const next = { ...limits }; for (const [name, stops] of [['perPack', PACK_STOPS], ['perTrade', TRADE_STOPS], ['perDay', DAY_STOPS]] as const) { const least = needs[name]; if (least === undefined || least <= limits[name]) continue; const stop = stops.find(s => s >= least); if (!stop) return null; next[name] = stop; }
  return next;
}
export function askAnswer(ask: Ask, now: number): Record<string, unknown> {
  if (ask.state === 'approved') return { ...ask.answer, approvedByOwner: true };
  if (ask.state === 'declined') return { done: false, declined: true, wanted: ask.text, next: 'The owner said no. Nothing was done. Do not ask for it again unless they bring it up.' };
  if (ask.until <= now) return { done: false, expired: true, wanted: ask.text, next: 'Nobody answered in time. Nothing was done. Ask the person whether they still want it.' };
  return { done: false, waitingForOwner: true, ask: ask.id, wanted: ask.text, why: ask.why, minutesLeft: Math.ceil((ask.until - now) / 60_000), next: 'Nothing has been done yet. Tell the person in one sentence what is waiting and why, and that they can approve or decline it on the Agents page. Then call owner_answer with this ask.' };
}
/** The same wish is asked only once at a time, and a few at most, so that an agent cannot bury its owner in questions. */
export function addAsk(doc: WalletDoc, agent: { id: string; name: string }, key: string, what: string, over: OverLimit, now: number): Ask {
  const open = waiting(doc, now), same = open.find(a => a.agent === agent.id && a.what === what); if (same) return same;
  if (open.length >= MAX_ASKS) throw new Refusal(`${MAX_ASKS} requests are already waiting for the owner on the Agents page. They have to answer those first.`);
  const ask: Ask = { id: `q${++doc.count}`, agent: agent.id, by: agent.name, at: now, until: now + ASK_MS, state: 'waiting', ...over.ask, key, what };
  doc.asks.unshift(ask); doc.asks.length = Math.min(doc.asks.length, 12); note(doc, { at: now, by: agent.name, kind: 'asked', text: `Asked you: ${ask.text}` }); return ask;
}
export function openAsk(doc: WalletDoc, id: string, now: number): Ask {
  const ask = doc.asks.find(a => a.id === id); if (!ask || ask.state !== 'waiting' || ask.until <= now) throw new Refusal('This request is not waiting any more.'); return ask;
}
export function closeAsk(doc: WalletDoc, ask: Ask, answer: Record<string, unknown> | null) {
  ask.state = answer ? 'approved' : 'declined'; if (!answer) return; ask.answer = answer; doc.done.unshift({ key: ask.key, what: ask.what, answer }); doc.done.length = Math.min(doc.done.length, 30);
}

export function status(doc: WalletDoc, now: number, prices: Prices | null) {
  const spent = spentToday(doc, now);
  return { practiceMoney: true, paused: doc.paused, balance: usd(doc.balance), coins: coinsOf(doc, prices).map(c => ({ amount: coinAmount(c.coin, c.units), worth: c.worth === null ? 'price not loaded' : usd(c.worth) })), limits: { biggestPack: usd(doc.limits.perPack * 100), biggestTrade: usd(doc.limits.perTrade * 100), packsPerDay: usd(doc.limits.perDay * 100), leftForPacksToday: usd(Math.max(0, doc.limits.perDay * 100 - spent)) },
    savedWallets: doc.saved.map(s => ({ name: s.name, address: shortAddress(s.address), ...(s.readyAt > now ? { readyInSeconds: Math.ceil((s.readyAt - now) / 1000) } : { ready: true }) })),
    cards: doc.cards.slice(0, 20).map(cardAnswer), ...(doc.cards.length > 20 ? { moreCards: doc.cards.length - 20 } : {}), ...(waiting(doc, now).length ? { waitingForOwner: waiting(doc, now).map(a => ({ ask: a.id, wanted: a.text, why: a.why })) } : {}), lastSale: doc.lastSale ? usd(doc.lastSale.amount) : 'none yet' };
}

export function buy(doc: WalletDoc, by: string, pack: Pack & { title: string }, count: number, history: readonly Pull[], now: number, random?: () => number, /** The owner said yes to exactly this. */ allowed = false) {
  awake(doc);
  const price = Math.round(pack.price * 100), total = price * count, day = doc.limits.perDay * 100, spent = spentToday(doc, now);
  if (total > doc.balance) throw new Refusal(`That is ${usd(total)}, and the agent wallet holds ${usd(doc.balance)}.`);
  if (doc.cards.length + count > MAX_CARDS) throw new Refusal('The agent wallet is full of cards. Sell some first.');
  const held = new Set(doc.cards.map(c => c.pull)), fresh = history.filter(p => !held.has(p.id));
  if (fresh.length < count) throw new Refusal('There are not enough recent pulls to replay for that many packs. Try fewer, or another pack.');
  // Asked last, so that the owner is only bothered with something that would work.
  const big = price > doc.limits.perPack * 100, much = spent + total > day;
  if ((big || much) && !allowed) throw new OverLimit({ text: `Open ${count} × ${pack.title}${count > 1 ? ` for ${usd(total)}` : ''}`, why: big ? `Over the ${usd(doc.limits.perPack * 100)} limit per pack` : `Over the ${usd(day)} daily limit for packs, with ${usd(Math.max(0, day - spent))} left`, needs: { ...(big ? { perPack: price / 100 } : {}), ...(much ? { perDay: (spent + total) / 100 } : {}) }, wanted: { do: 'buy', pack: pack.code, count } });
  const drawn = drawPulls(fresh, count, random), order = ++doc.count;
  const cards: HeldCard[] = drawn.map(p => ({ id: `c${++doc.count}`, pull: p.id, name: p.name, grade: p.grade, tier: p.tier, front: p.front, value: Math.round(p.value * 100), offer: Math.round(sellBack(p.value, pack.buyback) * 100), offerUntil: now + OFFER_MS, pack: pack.title, order }));
  doc.balance -= total; doc.spends = [...doc.spends.filter(s => s.at > now - DAY_MS), { at: now, amount: total }]; doc.cards.unshift(...cards);
  note(doc, { at: now, by, kind: 'bought', amount: -total, text: `Opened ${count === 1 ? '' : `${count} × `}${pack.title}`, cards: cards.slice(0, 10).map(({ name, tier, front, value }) => ({ name, tier, front, value })) });
  return { done: true, practiceMoney: true, opened: `${count} × ${pack.title}`, paid: usd(total), pulled: cards.map(cardAnswer), totalWorth: usd(cards.reduce((s, c) => s + c.value, 0)), balance: usd(doc.balance) };
}

/** Without a list it sells the cards from the newest opening, which is what "sell it" means. */
export function sell(doc: WalletDoc, by: string, ids: string[] | undefined, now: number) {
  awake(doc);
  if (!doc.cards.length) throw new Refusal('There are no cards in the agent wallet.');
  const newest = Math.max(...doc.cards.map(c => c.order)), chosen = ids ? [...new Set(ids)].map(id => { const card = doc.cards.find(c => c.id === id); if (!card) throw new Refusal(`Card ${id.slice(0, 12)} is not in the agent wallet.`); return card; }) : doc.cards.filter(c => c.order === newest);
  if (!chosen.length) throw new Refusal('Choose at least one card.');
  const late = chosen.find(c => c.offerUntil <= now); if (late) throw new Refusal(`The sell-back offer for ${late.name} has ended. Offers last 72 hours.`);
  const paid = chosen.reduce((sum, c) => sum + c.offer, 0), gone = new Set(chosen.map(c => c.id));
  doc.cards = doc.cards.filter(c => !gone.has(c.id)); doc.balance += paid; doc.lastSale = { amount: paid, sent: 0 };
  note(doc, { at: now, by, kind: 'sold', amount: paid, text: chosen.length === 1 ? `Sold ${chosen[0]!.name}` : `Sold ${chosen.length} cards`, cards: chosen.slice(0, 10).map(({ name, tier, front, value }) => ({ name, tier, front, value })) });
  return { done: true, practiceMoney: true, sold: chosen.map(c => c.name), received: usd(paid), balance: usd(doc.balance) };
}

/** How much of a coin: an amount of it, a share of what the wallet holds, or as much as is worth so many dollars. */
export type CoinPart = { amount: number } | { percent: number } | { amountUsd: number } | { units: number };
const holds = (doc: WalletDoc, coin: Coin) => coin === 'USDC' ? doc.balance * (UNIT / 100) : doc.coins[coin] ?? 0;
/** Dollars only exist in whole cents, everything else in units. */
const whole = (coin: Coin, units: number) => coin === 'USDC' ? Math.floor(units / (UNIT / 100) + 1e-6) * (UNIT / 100) : Math.floor(units);
function add(doc: WalletDoc, coin: Coin, units: number) { if (coin === 'USDC') doc.balance += Math.round(units / (UNIT / 100)); else { const left = (doc.coins[coin] ?? 0) + units; if (left > 0) doc.coins[coin] = left; else delete doc.coins[coin]; } }
function take(doc: WalletDoc, coin: Coin, part: CoinPart, prices: Prices | null): number {
  const held = holds(doc, coin), wanted = 'units' in part ? part.units : 'percent' in part ? held * part.percent / 100 : 'amount' in part ? Math.round(part.amount * UNIT) : part.amountUsd / priceOf(prices, coin) * UNIT, units = whole(coin, wanted);
  if (!held) throw new Refusal(`There is no ${coin} in the agent wallet.${Object.keys(doc.coins).length ? ` It holds ${[...Object.keys(doc.coins), ...(doc.balance ? ['USDC'] : [])].join(', ')}.` : ''}`);
  if (!Number.isSafeInteger(units) || units < 1) throw new Refusal('That amount is too small.');
  if (units > held) throw new Refusal(`That is ${coinAmount(coin, units)}, and the agent wallet holds ${coinAmount(coin, held)}.`);
  return units;
}

/** The same as on the real site: nothing between two stablecoins, 0.2% for the largest coins. Every coin here is one of the two. */
const feeOf = (from: Coin, to: Coin) => [from, to].every(c => c === 'USDC' || c === 'USDT') ? 0 : 0.002;
export function swap(doc: WalletDoc, by: string, from: Coin, to: Coin, part: CoinPart, prices: Prices | null, now: number, /** What the owner said yes to, in cents. */ allowed = 0) {
  awake(doc);
  if (from === to) throw new Refusal('Choose two different coins.');
  const paid = priceOf(prices, from), got = priceOf(prices, to), units = take(doc, from, part, prices), value = Math.round(units / UNIT * paid * 100), day = doc.trades.filter(at => at > now - DAY_MS);
  if (day.length >= MAX_TRADES) throw new Refusal(`The agent wallet already made ${MAX_TRADES} swaps in the last 24 hours. That is the most in one day.`);
  const out = whole(to, units * paid / got * (1 - feeOf(from, to))); if (!Number.isSafeInteger(out) || out < 1) throw new Refusal('That amount is too small to swap.');
  if (value > doc.limits.perTrade * 100 && value > allowed * 1.05) {
    if (allowed) throw new Refusal(`The price moved: this swap is worth ${usd(value)} now. Let your agent ask again.`);
    throw new OverLimit({ text: `Swap ${coinAmount(from, units)} for ${to}, worth about ${usd(value)}`, why: `Over the ${usd(doc.limits.perTrade * 100)} limit per trade`, needs: { perTrade: value / 100 }, wanted: { do: 'swap', from, to, units, value } });
  }
  add(doc, from, -units); add(doc, to, out); doc.trades = [...day, now];
  note(doc, { at: now, by, kind: 'swapped', text: `Swapped ${coinAmount(from, units)} for ${coinAmount(to, out)}` });
  return { done: true, practiceMoney: true, paid: coinAmount(from, units), received: coinAmount(to, out), price: `1 ${from} = ${coinAmount(to, Math.round(paid / got * UNIT))}`, feeIncluded: usd(Math.round(value * feeOf(from, to))), nowHolding: { [from]: coinAmount(from, holds(doc, from)), [to]: coinAmount(to, holds(doc, to)) } };
}

export type Part = { amountUsd: number } | { percent: number; of: 'last_sale' | 'balance' };
function readyWallet(doc: WalletDoc, name: string, now: number): Saved {
  const to = doc.saved.find(s => same(s.name, name));
  if (!to) throw new Refusal(doc.saved.length ? `There is no saved wallet with that name. Saved: ${doc.saved.map(s => s.name).join(', ')}. Only the owner can add one, on the Agents page.` : 'There are no saved wallets yet. Only the owner can add one, on the Agents page.');
  if (to.readyAt > now) throw new Refusal(`${to.name} is new and can be used in ${Math.ceil((to.readyAt - now) / 1000)} seconds.`);
  return to;
}
export function sendCoin(doc: WalletDoc, by: string, name: string, coin: Coin, part: CoinPart, prices: Prices | null, now: number) {
  awake(doc);
  const to = readyWallet(doc, name, now); if (!(COINS[coin].on as readonly string[]).includes(to.network)) throw new Refusal(`${to.name} is ${to.network === 'solana' ? 'a Solana' : 'an Ethereum-style'} wallet and cannot hold ${coin}. Swap it to USDC first.`);
  const units = take(doc, coin, part, prices), value = worth(prices, coin, units) ?? 0;
  add(doc, coin, -units); to.received += value; note(doc, { at: now, by, kind: 'sent', ...(value ? { amount: -value } : {}), text: `Sent ${coinAmount(coin, units)} to ${to.name}` });
  return { done: true, practiceMoney: true, sent: coinAmount(coin, units), to: to.name, address: shortAddress(to.address), left: coinAmount(coin, holds(doc, coin)) };
}
export function send(doc: WalletDoc, by: string, name: string, part: Part, now: number) {
  awake(doc);
  const to = readyWallet(doc, name, now);
  let amount: number;
  if ('amountUsd' in part) amount = Math.round(part.amountUsd * 100);
  else if (part.of === 'balance') amount = Math.floor(doc.balance * part.percent / 100);
  else {
    if (!doc.lastSale) throw new Refusal('Nothing has been sold yet, so there is no sale to take a share of.');
    amount = Math.floor(doc.lastSale.amount * part.percent / 100);
    if (doc.lastSale.sent + amount > doc.lastSale.amount) throw new Refusal(`${usd(doc.lastSale.sent)} of the last sale (${usd(doc.lastSale.amount)}) has already been sent.`);
  }
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Refusal('That amount is too small to send.');
  if (amount > doc.balance) throw new Refusal(`That is ${usd(amount)}, and the agent wallet holds ${usd(doc.balance)}.`);
  doc.balance -= amount; to.received += amount; if (!('amountUsd' in part) && part.of === 'last_sale') doc.lastSale!.sent += amount;
  note(doc, { at: now, by, kind: 'sent', amount: -amount, text: `Sent to ${to.name}` });
  return { done: true, practiceMoney: true, sent: usd(amount), to: to.name, address: shortAddress(to.address), balance: usd(doc.balance) };
}

// ---- Changes by the owner ----
export function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? plain(value) : '';
  // Agents read these names, so they stay short and cannot carry instructions or markup.
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .'&-]{0,23}$/u.test(name)) throw new Refusal('Use a short name with letters and numbers, up to 24 characters.');
  return name;
}
export function refuseSecret(text: string) { if (looksSecret(text)) throw new Refusal('That looks like a private key or seed phrase. Never paste it anywhere. Use the public address.'); }
export function saveWallet(doc: WalletDoc, rawName: unknown, rawAddress: unknown, now: number): Saved {
  const name = cleanName(rawName), text = typeof rawAddress === 'string' ? rawAddress : '';
  refuseSecret(text);
  const found = readAddress(text); if (!found) throw new Refusal('That is not a complete Solana or 0x address. Copy it again from your wallet.');
  if (doc.saved.length >= MAX_SAVED) throw new Refusal(`You can save up to ${MAX_SAVED} wallets.`);
  if (doc.saved.some(s => same(s.name, name))) throw new Refusal('You already have a saved wallet with that name.');
  if (doc.saved.some(s => s.address.toLowerCase() === found.address.toLowerCase())) throw new Refusal('That address is already saved.');
  const saved: Saved = { id: `w${++doc.count}`, name, ...found, readyAt: now + WAIT_MS, received: 0 };
  doc.saved.push(saved); note(doc, { at: now, by: 'You', kind: 'rules', text: `Saved the wallet ${name}` }); return saved;
}
export function setLimits(doc: WalletDoc, { perPack, perTrade, perDay }: Limits, now: number) {
  if (!(PACK_STOPS as readonly number[]).includes(perPack) || !(TRADE_STOPS as readonly number[]).includes(perTrade) || !(DAY_STOPS as readonly number[]).includes(perDay)) throw new Refusal('Choose one of the offered limits.');
  doc.limits = { perPack, perTrade, perDay };
  note(doc, { at: now, by: 'You', kind: 'rules', text: `Set limits: ${usd(perPack * 100)} per pack, ${usd(perTrade * 100)} per trade, ${usd(perDay * 100)} a day for packs` });
}
export function addAgent(doc: WalletDoc, rawName: unknown, now: number) {
  const name = cleanName(rawName); if (doc.agents.length >= MAX_AGENTS) throw new Refusal(`You can connect up to ${MAX_AGENTS} agents. Disconnect one first.`);
  const agent = { id: `a${++doc.count}`, name, made: now, used: 0 }; doc.agents.push(agent);
  note(doc, { at: now, by: 'You', kind: 'rules', text: `Connected ${name}` }); return agent;
}
