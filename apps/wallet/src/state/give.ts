// Giving one NFT away, from the owner's approval to the last answer of the network.
import type { Address } from 'viem';
import { encode58 } from '../../../../packages/markets/src/base58';
import { readTransaction } from '../../../../packages/markets/src/sol-message';
import { SwapError } from '../../../../packages/markets/src/types';
import { signEvm, signSolana } from '../core/sign';
import { short } from '../net/address';
import type { GiveReady as EvmGive } from '../net/evm';
import { checkGive, type GiveReady as SolGive } from '../net/nft-solana';
import type { Nft } from '../net/nfts';
import { note } from './log';
import { owner } from './money';
import { gaveAway, refreshNfts } from './nfts';
import { finish } from './pay';
import { evmPay, solanaGift, solanaPay } from './pays';
import { withKeys, withOwner } from './session';

export type GiveReady = { nft: Nft; to: string; /** What the network takes at most, and how much of it opens a place at the receiver. */ fee: bigint; opening: bigint; most: boolean; warn: 'program' | 'new' | null; way: EvmGive | SolGive };
export async function prepareGive(nft: Nft, to: string): Promise<GiveReady> {
  if (nft.net === 'solana') { const way = await solanaGift.prepare({ from: owner().solana, to, nft }); return { nft, to, fee: way.fee + way.opening, opening: way.opening, most: false, warn: way.fresh ? 'new' : null, way }; }
  if (nft.kind !== 'erc721' && nft.kind !== 'erc1155') throw new SwapError('This wallet cannot send this kind of NFT yet.');
  const way = await evmPay[nft.net].give({ from: owner().evm, to: to as Address, contract: nft.contract, id: nft.id, kind: nft.kind }); return { nft, to, fee: way.fee, opening: 0n, most: true, warn: way.contract ? 'program' : way.fresh ? 'new' : null, way };
}
/** Asks the owner, signs, writes it down, sends. `sending` is called as soon as the owner has approved. */
export async function give(ready: GiveReady, name: string | null, sending: () => void): Promise<string> {
  const { nft, to, way } = ready, called = nft.name.length > 44 ? `${[...nft.name].slice(0, 42).join('').trim()}…` : nft.name, title = `Sent ${called}`, detail = `To ${name ?? short(to)}`, why = `Send ${called}`, entry = { kind: 'send' as const, title, detail, state: 'waiting' as const, to, chain: nft.net };
  const done = (id: string) => { gaveAway(nft); setTimeout(() => { void refreshNfts(nft.net); }, 20_000); return id; };
  if (way.chain !== 'solana') {
    const api = evmPay[way.chain], signed = await withOwner(why, true, async key => { sending(); return withKeys(key, k => signEvm(way.tx, k.evm, k.addresses.evm)); });
    note({ ...entry, id: signed.hash, at: Date.now(), wallet: way.give.from, nonce: way.tx.nonce }); return done(await finish(signed.hash, way.chain, async () => { await api.broadcast(signed); await api.follow(signed.hash); }));
  }
  const signed = await withOwner(why, true, async key => { sending(); // The time it took to approve may have made the prepared one too old, so it is prepared once more with exactly the same content.
    const fresh = await solanaGift.prepare(way.give); checkGive(fresh.base64, fresh.give, fresh.place); if (fresh.opening > way.opening || fresh.give.to !== to || fresh.give.nft.contract !== nft.contract) throw new SwapError('The cost of this changed, so nothing was signed. Look at it again.');
    return { base64: await withKeys(key, async k => signSolana(fresh.base64, k.solana, k.addresses.solana)), blockhash: fresh.blockhash }; }), id = encode58(readTransaction(signed.base64).signatures[0]!);
  note({ ...entry, id, at: Date.now(), wallet: way.give.from, blockhash: signed.blockhash }); return done(await finish(id, 'solana', () => solanaPay.send(signed.base64, id, signed.blockhash)));
}
