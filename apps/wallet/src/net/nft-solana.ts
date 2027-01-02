// Giving away an NFT on Solana. There are three ways they are made, each with its own transfer. As with payments, the
// transaction is built here, read back as if it came from a stranger, and tried out on the live network without sending.
import { decode58, encode58 } from '../../../../packages/markets/src/base58';
import { readHolding } from '../../../../packages/markets/src/sol-guard';
import { littleEndian, programAddress, PROGRAM, readTransaction, tokenAccount } from '../../../../packages/markets/src/sol-message';
import { SOLANA_RPC, solanaNode, type Account } from '../../../../packages/markets/src/sol-rpc';
import { SwapError } from '../../../../packages/markets/src/types';
import { askSolana, type Nft } from './nfts';
import { compile, type Key, type Step } from './solana-tx';

export const METADATA = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s', CORE = 'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d', RULES = 'auth9SigNpDKz4sJJ1DfCTuZrZNSAgh9sFD3rboVmgg', SYSVAR = 'Sysvar1nstructions1111111111111111111111111';
const UNITS = 250_000, PRICE = 60_000n, text = new TextEncoder();
export const GIVE_FEE = 5000n + (BigInt(UNITS) * PRICE + 999_999n) / 1_000_000n;
export type Give = { from: string; to: string; nft: Pick<Nft, 'kind' | 'contract' | 'program' | 'name'> };
/** What the network itself says about it. Nothing here comes from a list. */
export type Place = { source: string; rules: string | null; collection: string | null };
const le = (n: bigint, size: number) => Uint8Array.from({ length: size }, (_, i) => Number(n >> BigInt(8 * i) & 255n));
const seeds = (mint: string, ...more: Uint8Array[]) => programAddress([text.encode('metadata'), decode58(METADATA)!, decode58(mint)!, ...more], METADATA);
export const papers = (mint: string): string => seeds(mint);
const record = (mint: string, account: string) => seeds(mint, text.encode('token_record'), decode58(account)!);
const budget: Step[] = [{ program: PROGRAM.budget, keys: [], data: Uint8Array.of(2, ...le(BigInt(UNITS), 4)) }, { program: PROGRAM.budget, keys: [], data: Uint8Array.of(3, ...le(PRICE, 8)) }];

/** The places at the receiver that this gift may open. */
function opens({ to, nft }: Give): string[] { if (nft.kind === 'core') return []; const target = tokenAccount(to, nft.contract, nft.program ?? PROGRAM.token); return nft.kind === 'guarded' ? [target, record(nft.contract, target)] : [target]; }
/** The one or two steps that hand it over. */
function steps(g: Give, p: Place): Step[] {
  const { from, to, nft } = g, mint = nft.contract, me: Key = { address: from, signer: true, writable: true };
  if (nft.kind === 'core') return [{ program: CORE, keys: [{ address: mint, writable: true }, { address: p.collection ?? CORE }, me, { address: CORE }, { address: to }, { address: PROGRAM.system }, { address: CORE }], data: Uint8Array.of(14, 0) }];
  const program = nft.program ?? PROGRAM.token, target = tokenAccount(to, mint, program);
  if (nft.kind === 'plain') return [{ program: PROGRAM.associated, keys: [me, { address: target, writable: true }, { address: to }, { address: mint }, { address: PROGRAM.system }, { address: program }], data: Uint8Array.of(1) }, { program, keys: [{ address: p.source, writable: true }, { address: mint }, { address: target, writable: true }, { address: from, signer: true }], data: Uint8Array.of(12, ...le(1n, 8), 0) }];
  if (nft.kind !== 'guarded' || program !== PROGRAM.token) throw new SwapError('This wallet cannot send this kind of NFT yet.');
  return [{ program: METADATA, keys: [{ address: p.source, writable: true }, { address: from }, { address: target, writable: true }, { address: to }, { address: mint }, { address: papers(mint), writable: true }, { address: seeds(mint, text.encode('edition')) }, { address: record(mint, p.source), writable: true }, { address: record(mint, target), writable: true }, { address: from, signer: true }, me,
    { address: PROGRAM.system }, { address: SYSVAR }, { address: program }, { address: PROGRAM.associated }, { address: p.rules ? RULES : METADATA }, { address: p.rules ?? METADATA }], data: Uint8Array.of(49, 0, ...le(1n, 8), 0) }];
}
export const buildGive = (g: Give, p: Place, blockhash: string): string => compile(g.from, [...budget, ...steps(g, p)], blockhash);
/** Refuses anything that is not exactly this one gift. */
export function checkGive(base64: string, g: Give, p: Place): { blockhash: string } {
  const { signatures, parsed } = readTransaction(base64), want = [...budget, ...steps(g, p)], same = (a: ArrayLike<unknown>, b: ArrayLike<unknown>) => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
  const ok = signatures.length === 1 && parsed.payer === g.from && !parsed.lookups.length && parsed.instructions.length === want.length && parsed.instructions.every((i, n) => i.program === want[n]!.program && same(i.data, want[n]!.data) && same(i.accounts, want[n]!.keys.map(k => k.address)));
  if (!ok) throw new SwapError('This gift was not built correctly, so nothing was signed.'); return { blockhash: parsed.blockhash };
}
/** The rules its maker gave it, read from its papers on the network. */
export function readPapers(a: Account | null, mint: string): { guarded: boolean; rules: string | null } {
  const bad = (): never => { throw new SwapError('The papers of this NFT could not be read, so it was not prepared.'); };
  if (!a) return { guarded: false, rules: null }; const d = a.data; if (a.owner !== METADATA || d[0] !== 4 || encode58(d.slice(33, 65)) !== mint) return bad();
  let at = 65; const view = new DataView(d.buffer, d.byteOffset, d.byteLength), u32 = () => { if (at + 4 > d.length) bad(); const n = view.getUint32(at, true); at += 4; return n; }, some = () => { const v = d[at++]; if (v === undefined || v > 1) bad(); return v === 1; };
  for (let i = 0; i < 3; i++) { const n = u32(); if (n > 1000) bad(); at += n; } at += 2; if (some()) { const n = u32(); if (n > 5) bad(); at += n * 34; } at += 2; if (some()) at++; let kind: number | null = null; if (some()) kind = d[at++]!; if (some()) at += 33; if (some()) at += 17; if (some()) at += 9;
  const guarded = kind === 4 || kind === 5; let rules: string | null = null; if (guarded && some()) { at++; if (some()) { if (at + 32 > d.length) bad(); rules = encode58(d.slice(at, at + 32)); } } return { guarded, rules };
}
/** A Core NFT: who has it, and which collection it belongs to. */
export function readCore(a: Account | null): { owner: string; collection: string | null } | null { if (!a || a.owner !== CORE || a.data[0] !== 1 || a.data.length < 66) return null; return { owner: encode58(a.data.slice(1, 33)), collection: a.data[33] === 2 ? encode58(a.data.slice(34, 66)) : null }; }

export type GiveReady = { chain: 'solana'; give: Give; place: Place; base64: string; blockhash: string; fee: bigint; /** Lamports that open places for it at the receiver. */ opening: bigint; fresh: boolean };
export function solanaGifts(url: string = SOLANA_RPC.mainnet, get: typeof fetch = (...a) => fetch(...a), site = 'https://beta.error402.io', lists?: string | null) {
  const node = solanaNode(url, get), lamports = (a: Account | null | undefined) => a?.lamports ?? 0n, gone = (n: Give['nft']) => new SwapError(`${n.name} is no longer in this wallet.`);
  /** It is usually in the standard account. When it is not, a node that knows all accounts is asked. */
  async function find({ from, nft }: Give): Promise<string> {
    const usual = tokenAccount(from, nft.contract, nft.program ?? PROGRAM.token), ok = (a: Account | null | undefined) => { const h = readHolding(a ?? null); return !!h && h.owner === from && h.mint === nft.contract && h.amount > 0n; }; if (ok((await node.accounts([usual]))[0])) return usual;
    const answer = await askSolana(from, nft.contract, get, site, lists).catch(() => null) as { result?: { value?: { pubkey?: unknown }[] } } | null;
    const places = (answer?.result?.value ?? []).map(v => v?.pubkey).filter((p): p is string => typeof p === 'string' && decode58(p)?.length === 32).slice(0, 8), states = places.length ? await node.accounts(places) : [], at = states.findIndex(ok); if (at < 0) throw gone(nft); return places[at]!;
  }
  return { node,
    async prepare(give: Give): Promise<GiveReady> {
      const { from, to, nft } = give, core = nft.kind === 'core'; if (to === from) throw new SwapError('This is your own address. It is already there.'); if (nft.kind === 'compressed') throw new SwapError('This wallet cannot send this kind of NFT yet.');
      const source = core ? nft.contract : await find(give);
      const [[payer, receiver, held, mint, paper], blockhash] = await Promise.all([node.accounts([from, to, source, nft.contract, papers(nft.contract)]), node.latest()]);
      if (receiver && receiver.owner !== PROGRAM.system) throw new SwapError('This address belongs to a program or a coin, not to a wallet. Ask for the wallet address.');
      let place: Place, real = give;
      if (core) { const c = readCore(held ?? null); if (!c || c.owner !== from) throw gone(nft); place = { source, rules: null, collection: c.collection }; }
      else {
        if (!mint || mint.owner !== (nft.program ?? PROGRAM.token) || mint.data.length < 82 || mint.data[44] !== 0 || littleEndian(mint.data.slice(36, 44)) !== 1n) throw new SwapError('This is a coin and not an NFT, so it was not prepared.');
        // How it has to be sent is decided by its papers on the network, whatever a list said.
        const p = nft.program === PROGRAM.token2022 ? { guarded: false, rules: null } : readPapers(paper ?? null, nft.contract); place = { source, rules: p.rules, collection: null }; real = { ...give, nft: { ...nft, kind: p.guarded ? 'guarded' : 'plain' } };
      }
      if (lamports(payer) < GIVE_FEE) throw new SwapError('You need a little SOL for the network fee.');
      const base64 = buildGive(real, place, blockhash); checkGive(base64, real, place);
      const opened = opens(real), watched = [from, source, ...opened], [before, run] = await Promise.all([node.accounts(watched), node.simulate(base64, watched)]), after = run.accounts, logs = run.logs.join('\n') + JSON.stringify(run.error);
      if (run.error) throw new SwapError(/insufficient (lamports|funds)|InsufficientFunds|"Custom":1}/i.test(logs) ? 'You need a little more SOL to send it.' : 'A test run failed, so nothing was signed. This NFT may be listed for sale, locked, or not allowed to move.');
      const opening = opened.reduce((sum, _, i) => sum + (before[i + 2] ? 0n : lamports(after[i + 2])), 0n), spent = lamports(before[0]) - lamports(after[0]);
      if (after[0]?.owner !== PROGRAM.system || after[0].data.length || spent > GIVE_FEE + opening || opening > 10_000_000n) throw new SwapError('A test run showed that more would leave your wallet than this NFT, so nothing was signed.');
      const moved = core ? readCore(after[1] ?? null)?.owner === to : (() => { const was = readHolding(before[1] ?? null), now = readHolding(after[1] ?? null), there = readHolding(after[2] ?? null), had = readHolding(before[2] ?? null); return !!was && (now?.amount ?? 0n) === was.amount - 1n && !!there && there.owner === to && there.mint === nft.contract && there.amount === (had?.amount ?? 0n) + 1n; })();
      if (!moved) throw new SwapError('A test run showed that it would not arrive, so nothing was signed.');
      return { chain: 'solana', give: real, place, base64, blockhash, fee: GIVE_FEE, opening, fresh: !receiver };
    } };
}
