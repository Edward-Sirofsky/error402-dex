// Payments on Ethereum, Avalanche and zkSYS, which all work the same way, and the small bridge that lets the website's swap
// engine use this app's own keys.
import { createPublicClient, decodeFunctionData, encodeFunctionData, erc20Abi, erc721Abi, fallback, getAddress, http, parseAbi, type Address, type Hex, type PublicClient } from 'viem';
import { AVALANCHE, KYBER_ROUTER } from '../../../../packages/markets/src/kyber';
import { SwapError, type Coin } from '../../../../packages/markets/src/types';
import type { EvmTransaction } from '../core/sign';
import { EVM, INFO, type EvmNet } from './networks';

export type Payment = { from: Address; to: Address; coin: Coin; amount: bigint };
export type Ready = { chain: EvmNet; payment: Payment; tx: EvmTransaction; /** The most the network can take, in the network's own coin. */ fee: bigint; /** The receiver is a contract, such as a shared wallet. */ contract: boolean; fresh: boolean };
/** One NFT to one person. */
export type Give = { from: Address; to: Address; contract: string; id: string; kind: 'erc721' | 'erc1155' };
export type GiveReady = { chain: EvmNet; give: Give; tx: EvmTransaction; fee: bigint; contract: boolean; fresh: boolean };
const MANY = parseAbi(['function balanceOf(address owner, uint256 id) view returns (uint256)', 'function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)']);
export type Signer = (tx: EvmTransaction) => Promise<{ raw: Hex; hash: Hex }>;
/** Nothing this app does needs more than this. A wrong answer from the network can never empty the wallet through fees. */
const MOST_GAS = 3_000_000n, MOST_PAYMENT_GAS = 400_000n;
// `ccipRead` would let any contract make this app call a web address of its choice, and so learn where its user is.
export const evmClient = (net: EvmNet): PublicClient => createPublicClient({ ccipRead: false, chain: EVM[net].chain, transport: fallback(EVM[net].rpc.map(url => http(url, { timeout: 15_000 }))), batch: { multicall: true } }) as PublicClient;
const said = (error: unknown) => `${(error as { shortMessage?: string }).shortMessage ?? ''} ${(error as { details?: string }).details ?? ''} ${(error as Error).message ?? ''}`;
export function evmPayments(net: EvmNet, client: PublicClient = evmClient(net)) {
  const { name, symbol, most: mostPrice, id: chainId } = EVM[net], quiet = `The ${name} network did not answer. Try again in a moment.`;
  async function price() {
    const f = await client.estimateFeesPerGas().catch(() => { throw new SwapError(quiet); });
    if (f.maxFeePerGas > mostPrice) throw new SwapError(`The ${name} network is far more expensive than usual right now, so this was stopped. Try again later.`); return { maxFeePerGas: f.maxFeePerGas, maxPriorityFeePerGas: f.maxPriorityFeePerGas > f.maxFeePerGas ? f.maxFeePerGas : f.maxPriorityFeePerGas };
  }
  /** Hands a signed transaction to the network. The same one can be handed over again without any risk. */
  async function broadcast({ raw, hash }: { raw: Hex; hash: Hex }): Promise<Hex> {
    for (let i = 0; ; i++) try { const back = await client.sendRawTransaction({ serializedTransaction: raw }); if (back !== hash) throw new SwapError('The network answered with another transaction id. Look at Activity before you try again.', true, hash); return hash; }
    catch (error) {
      if (error instanceof SwapError) throw error; const text = said(error); if (/already known|already exists/i.test(text)) return hash;
      if (/insufficient funds/i.test(text)) throw new SwapError(`You need a little more ${symbol} for the network fee. Nothing was sent.`);
      if (/nonce too low|underpriced|exceeds block gas|intrinsic gas/i.test(text) && !i) throw new SwapError('The network did not take this, so nothing was sent. Try again.');
      // No clear answer: the network may have it. Asking again with the same signed transaction is safe.
      if (i >= 2) { if (await client.getTransaction({ hash }).then(() => true, () => false)) return hash; throw new SwapError('The connection dropped while sending. Look at Activity before you try again.', true, hash); } await new Promise(done => setTimeout(done, 1200));
    }
  }
  return { client, broadcast,
    async prepare(payment: Payment): Promise<Ready> {
      const { from, to, coin, amount } = payment, call = coin.native ? { to, data: '0x' as Hex, value: amount } : { to: getAddress(coin.id), data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }), value: 0n };
      if (!coin.native && to.toLowerCase() === coin.id.toLowerCase()) throw new SwapError(`This is the address of ${coin.symbol} itself. Coins sent there are lost.`);
      const [avax, held, code, used, nonce, fees] = await Promise.all([client.getBalance({ address: from }), coin.native ? null : client.readContract({ address: getAddress(coin.id), abi: erc20Abi, functionName: 'balanceOf', args: [from] }), client.getCode({ address: to }), client.getTransactionCount({ address: to }), client.getTransactionCount({ address: from, blockTag: 'pending' }), price()]).catch(error => { throw error instanceof SwapError ? error : new SwapError(quiet); });
      if ((held ?? avax) < amount) throw new SwapError(`You do not have that much ${coin.symbol}.`);
      let gas: bigint;
      // Some coins, such as USDT on Ethereum, answer a good transfer with nothing at all. Only a clear "no" counts as one.
      try { if (!coin.native) { const { data } = await client.call({ account: from, ...call }); if (data && data !== '0x' && BigInt(data) !== 1n) throw new Error('refused'); } gas = await client.estimateGas({ account: from, ...call }); }
      catch (error) { throw new SwapError(/insufficient funds/i.test(said(error)) ? coin.native ? `That is more ${symbol} than you have after the network fee.` : `You need a little ${symbol} for the network fee.` : 'A test run of this payment failed, so nothing was signed. The coin or the receiver does not allow it.'); }
      // Code that starts with ef0100 only marks an ordinary wallet with extra abilities.
      const program = !!code && code !== '0x' && !code.startsWith('0xef0100');
      gas = coin.native && gas === 21_000n ? gas : gas * 5n / 4n; const fee = gas * fees.maxFeePerGas; if (gas > MOST_PAYMENT_GAS && net !== 'zksys' || gas > MOST_GAS) throw new SwapError('This payment would need far too much network fee, so it was stopped.');
      if (avax < call.value + fee) throw new SwapError(coin.native ? `That is more ${symbol} than you have after the network fee.` : `You need a little more ${symbol} for the network fee.`);
      return { chain: net, payment, tx: { chainId, ...call, gas, nonce, ...fees }, fee, contract: program, fresh: !used && !program };
    },
    /** Gives one NFT away. Who has it is asked at its own contract, and the handover is tried out first. */
    async give(give: Give): Promise<GiveReady> {
      const { from, to, kind } = give, contract = getAddress(give.contract), id = BigInt(give.id), one = kind === 'erc721'; if (to === contract) throw new SwapError('This is the address of the NFT itself. It would be lost there.'); if (to === from) throw new SwapError('This is your own address. It is already there.');
      const data = one ? encodeFunctionData({ abi: erc721Abi, functionName: 'safeTransferFrom', args: [from, to, id] }) : encodeFunctionData({ abi: MANY, functionName: 'safeTransferFrom', args: [from, to, id, 1n, '0x'] }), call = { to: contract, data, value: 0n };
      const mine = (one ? client.readContract({ address: contract, abi: erc721Abi, functionName: 'ownerOf', args: [id] }).then(o => o === from) : client.readContract({ address: contract, abi: MANY, functionName: 'balanceOf', args: [from, id] }).then(n => n > 0n)).catch(error => { if (/revert|returned no data/i.test(said(error))) return false; throw error; });
      const [held, has, code, used, nonce, fees] = await Promise.all([client.getBalance({ address: from }), mine, client.getCode({ address: to }), client.getTransactionCount({ address: to }), client.getTransactionCount({ address: from, blockTag: 'pending' }), price()]).catch(error => { throw error instanceof SwapError ? error : new SwapError(quiet); });
      if (!has) throw new SwapError('This NFT is no longer in this wallet.'); let gas: bigint;
      try { await client.call({ account: from, ...call }); gas = await client.estimateGas({ account: from, ...call }); } catch (error) { throw new SwapError(/insufficient funds/i.test(said(error)) ? `You need a little ${symbol} for the network fee.` : 'A test run failed, so nothing was signed. This NFT or the receiver does not allow it.'); }
      gas = gas * 5n / 4n; const fee = gas * fees.maxFeePerGas; if (gas > MOST_PAYMENT_GAS) throw new SwapError('This NFT would need far too much network fee, so it was stopped.'); if (held < fee) throw new SwapError(`You need a little more ${symbol} for the network fee.`);
      const program = !!code && code !== '0x' && !code.startsWith('0xef0100'); return { chain: net, give, tx: { chainId, ...call, gas, nonce, ...fees }, fee, contract: program, fresh: !used && !program };
    },
    /** A call our website asks for on the test network, such as a practice swap. It is tried out first, and is never for a network with real money. */
    async call(from: Address, ask: { to: string; data: string; value: string; gas: string }): Promise<{ tx: EvmTransaction; fee: bigint }> {
      if (net !== 'zksys') throw new SwapError('The website can only ask for this on the test network.'); const call = { to: getAddress(ask.to), data: ask.data as Hex, value: BigInt(ask.value) }, gas = BigInt(ask.gas); if (gas > MOST_GAS || gas < 21_000n) throw new SwapError('This request does not fit the test network.');
      const [held, nonce, fees] = await Promise.all([client.getBalance({ address: from }), client.getTransactionCount({ address: from, blockTag: 'pending' }), price()]).catch(error => { throw error instanceof SwapError ? error : new SwapError(quiet); }), fee = gas * fees.maxFeePerGas; if (held < call.value + fee) throw new SwapError(`There is not enough ${INFO[net].coin.symbol} in this wallet for it.`);
      try { await client.call({ account: from, ...call, gas }); } catch { throw new SwapError('The test network would refuse this, so nothing was sent. Get a new price on the website.'); } return { tx: { chainId, ...call, gas, nonce, ...fees }, fee };
    },
    async follow(hash: Hex): Promise<void> {
      let receipt; try { receipt = await client.waitForTransactionReceipt({ hash, timeout: 90_000, pollingInterval: 1200 }); } catch { throw new SwapError('Sent, but the network has not confirmed it yet. Do not send it again. Look at Activity in a minute.', true, hash); }
      if (receipt.status !== 'success') throw new SwapError('The network turned this payment down. You still have your coins. Only the network fee was used.');
    },
    /** The most of the network's own coin that can be sent when the network fee comes out of the same balance. */
    async most(from: Address, to: Address): Promise<bigint> {
      const [held, f, need] = await Promise.all([client.getBalance({ address: from }), price(), client.estimateGas({ account: from, to, value: 1n }).catch(() => 21_000n)]).catch(error => { throw error instanceof SwapError ? error : new SwapError(quiet); }), gas = need === 21_000n ? need : need * 5n / 4n, left = held - gas * f.maxFeePerGas; return left > 0n ? left : 0n;
    },
    /** What became of something that was sent. */
    async settle(e: { id: string; wallet: string; at: number; nonce?: number }): Promise<'done' | 'failed' | 'waiting' | 'unclear' | 'never'> {
      try { return (await client.getTransactionReceipt({ hash: e.id as Hex })).status === 'success' ? 'done' : 'failed'; } catch (error) { if ((error as Error).name !== 'TransactionReceiptNotFoundError') throw error; }
      const used = await client.getTransactionCount({ address: e.wallet as Address }); return e.nonce !== undefined && used > e.nonce && Date.now() - e.at > 60_000 ? 'unclear' : 'waiting';
    },
    /**
     * What the swap engine sees as "the wallet". It can only do two things: allow KyberSwap to take exactly the coin and
     * amount of this one swap, and call KyberSwap. The engine has already read the call; this is a second, separate lock.
     */
    swapper(owner: Address, swap: { from: Coin; input: bigint }, sign: Signer) {
      const no = (message: string, code = 4200) => Object.assign(new Error(message), { code });
      return { request: async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
        if (method === 'eth_chainId') return AVALANCHE.hex; if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [owner]; if (method !== 'eth_sendTransaction') throw no('Not supported.');
        const t = (params as { from: string; to: string; data: Hex; value: Hex; gas: Hex; chainId: string }[])[0]!, to = getAddress(t.to), value = BigInt(t.value ?? 0), gas = BigInt(t.gas);
        if (getAddress(t.from) !== owner || t.chainId !== AVALANCHE.hex || gas > MOST_GAS) throw no('This request does not fit this wallet.');
        if (to !== KYBER_ROUTER) {
          let ok = false; try { const c = decodeFunctionData({ abi: erc20Abi, data: t.data }); ok = !swap.from.native && to === getAddress(swap.from.id) && value === 0n && c.functionName === 'approve' && c.args[0] === KYBER_ROUTER && c.args[1] === swap.input; } catch { /* stays false */ }
          if (!ok) throw no('This app only signs exactly the swap you confirmed.');
        } else if (value !== (swap.from.native ? swap.input : 0n)) throw no('This app only signs exactly the swap you confirmed.');
        let signed; try { const [nonce, fees] = await Promise.all([client.getTransactionCount({ address: owner, blockTag: 'pending' }), price()]); signed = await sign({ chainId: AVALANCHE.id, to, data: t.data, value, gas, nonce, ...fees }); } catch (error) { throw no(error instanceof Error ? error.message : 'Could not sign.'); }
        try { return await broadcast(signed); } catch (error) { if (error instanceof SwapError && !error.sent) throw no(error.message); return signed.hash; }
      } };
    } };
}
