import { createPublicClient, http, parseUnits, formatUnits, zeroAddress, type PublicClient, type Address } from 'viem';
import { AGENT_ASSETS, parseAgentIntent, type AgentIntent } from '../../dex/src/agent-intent.js';
import { reviewSite, tradeReviewUrl } from '../../dex/src/agent-handoff.js';
import { currentHead, explorerHead, HeadError } from '../../dex/src/chain-head.js';
import { largestSwap, shortAmount, withinLimit, type Hop } from '../../dex/src/swap-limit.js';
import zksysTestnet from '../../dex/deployments/zksys-testnet.json' with { type: 'json' };
import { CLOSED, type Live } from '../../markets/src/live.js';
import { chain, RPC, CHAIN_ID, route, minimumOutput, routerAbi, factoryAbi, pairAbi, erc20, type Deployment } from '../../dex/src/shared.js';

export const deployment = zksysTestnet as Deployment;
export const rpc = createPublicClient({ chain, transport: http(RPC, { timeout: 8_000, retryCount: 0 }) });
export class AgentReadError extends Error {}
/** Where links point when the tools run as a local program. The web version points at the site it is served from. */
export const reviewBase = () => reviewSite((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ERROR402_REVIEW_URL);
export function capabilities(site = reviewBase(), live: Live = CLOSED) {
  return { mode: 'you prepare, the person approves in their own wallet', signingEnabled: false, autonomousExecution: false,
    avalanche: { realCoins: true, swapsOpen: live.swaps.avalanche, error402Fee: live.fees.avalanche ? { betweenStablecoins: 'no fee, sponsored by error402', topCoins: `${live.fees.avalanche.top / 100}%`, otherCoins: `${live.fees.avalanche.other / 100}%` } : 'none', tools: ['find_coin', 'quote_swap', 'prepare_swap'] },
    zksysTestnet: { chainId: CHAIN_ID, testAssetsOnly: true, supportedAssets: AGENT_ASSETS, tools: ['list_spot_markets', 'quote_spot_swap', 'prepare_spot_swap'] },
    available: ['live prices for any coin on Avalanche', 'a link with a swap filled in', 'test swaps on the zkSYS testnet', 'list card packs with odds', 'show the best cards in a pack', 'prepare a link to a demo pack opening'],
    unavailable: ['send transactions', 'sign', 'hold keys', 'swaps on Solana', 'shorting', 'automatic approvals', 'buying or opening packs'],
    reviewSite: site, warning: 'A saved connection is not an always-running agent or wallet permission. Network and host-client availability still apply.' };
}
export function markets() {
  return { network: 'zksys-testnet', chainId: CHAIN_ID, router: deployment.router,
    markets: [{ pair: 'TSYS / ZKSYS', address: deployment.pairZKSYS }, { pair: 'TSYS / tUSD', address: deployment.pairUSD }],
    status: 'configured-deployment-not-live-liquidity', feeBpsPerPool: 30, slippageBps: 50,
    note: 'Read a fresh quote before assessing a route. Token-to-token swaps route through wrapped TSYS and traverse two pools.' };
}
export function prepare(input: { from: string; to: string; amount: string }, site = reviewBase()) {
  const intent = parseAgentIntent({ version: 1, chainId: CHAIN_ID, kind: 'spot-swap', ...input, slippageBps: 50 });
  return { status: 'unsigned-unquoted-draft', executionEnabled: false, intent,
    reviewUrl: tradeReviewUrl(intent, site),
    intentJson: JSON.stringify(intent, null, 2),
    next: 'Give the person reviewUrl as a clickable Review trade link. It opens the draft in error402 without copying JSON. They review it, request a fresh quote and confirm in their wallet. Never claim this draft executed. No wallet access or transaction is authorized by this link.' };
}
/** A quote is refused when reading it took longer than this after the newest block was checked. */
const READ_LIMIT_MS = 60_000;
export async function quoteSwap(intentValue: AgentIntent, client: PublicClient = rpc as PublicClient, config: Deployment = deployment, now: () => number = Date.now, witness: () => Promise<bigint> = explorerHead) {
  const intent = parseAgentIntent(intentValue);
  if (config.chainId !== CHAIN_ID) throw new AgentReadError('Wrong network. Only zkSYS testnet 57057 is allowed.');
  if (!config.router || !config.factory || !config.wrappedSYS || !config.protocolFeeRecipient) throw new AgentReadError('Testnet deployment is incomplete.');
  const started = now();
  const block = await currentHead(client, now, witness).catch((error: unknown) => { throw error instanceof HeadError ? new AgentReadError(error.message) : error; });
  const blockNumber = block.number;
  const addressOf = (symbol: string): Address => symbol === 'TSYS' ? config.wrappedSYS! : symbol === 'ZKSYS' ? config.zksys : config.tusd;
  const inputAsset = AGENT_ASSETS.find(asset => asset.symbol === intent.from)!;
  const outputAsset = AGENT_ASSETS.find(asset => asset.symbol === intent.to)!;
  const [factory, wrapped, recipient] = await Promise.all([
    client.readContract({ address: config.router, abi: routerAbi, functionName: 'factory', blockNumber }),
    client.readContract({ address: config.router, abi: routerAbi, functionName: 'WETH', blockNumber }),
    client.readContract({ address: config.factory, abi: factoryAbi, functionName: 'feeTo', blockNumber }),
  ]);
  if (factory.toLowerCase() !== config.factory.toLowerCase() || wrapped.toLowerCase() !== config.wrappedSYS.toLowerCase() || recipient.toLowerCase() !== config.protocolFeeRecipient.toLowerCase()) throw new AgentReadError('Deployment configuration differs from the configured testnet contracts.');
  for (const asset of [inputAsset, outputAsset]) {
    if (asset.symbol !== 'TSYS' && await client.readContract({ address: addressOf(asset.symbol), abi: erc20, functionName: 'decimals', blockNumber }) !== asset.decimals) throw new AgentReadError('Token decimals changed. Quote refused.');
  }
  const path = route(addressOf(intent.from), addressOf(intent.to), config.wrappedSYS);
  const amountIn = parseUnits(intent.amount, inputAsset.decimals);
  const amounts = await client.readContract({ address: config.router, abi: routerAbi, functionName: 'getAmountsOut', args: [amountIn, path], blockNumber });
  const output = amounts.at(-1);
  if (!output || output <= 0n) throw new AgentReadError('No positive swap output.');
  let spot = amountIn;
  const hops: Hop[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const pair = await client.readContract({ address: config.factory, abi: factoryAbi, functionName: 'getPair', args: [path[i]!, path[i + 1]!], blockNumber });
    if (pair === zeroAddress) throw new AgentReadError('No pool for this route.');
    const [reserves, token0] = await Promise.all([
      client.readContract({ address: pair, abi: pairAbi, functionName: 'getReserves', blockNumber }),
      client.readContract({ address: pair, abi: pairAbi, functionName: 'token0', blockNumber }),
    ]);
    const first = token0.toLowerCase() === path[i]!.toLowerCase();
    const reserveIn = first ? reserves[0] : reserves[1], reserveOut = first ? reserves[1] : reserves[0];
    if (reserveIn <= 0n || reserveOut <= 0n) throw new AgentReadError('Pool liquidity is unavailable.');
    hops.push({ in: reserveIn, out: reserveOut });
    spot = spot * reserveOut / reserveIn;
  }
  if (spot <= 0n || output > spot) throw new AgentReadError('Invalid reserve comparison.');
  const largest = largestSwap(hops), largestAmountIn = shortAmount(largest, inputAsset.decimals);
  if (!withinLimit(spot, output)) throw new AgentReadError(`Price difference including pool fees exceeds 5%. ${largest > 0n ? `This pool is small: the most it accepts right now is ${largestAmountIn} ${intent.from}. Offer that amount or less.` : 'This pool is almost empty, so no amount works right now.'} Nothing was sent.`);
  if (now() - started > READ_LIMIT_MS) throw new AgentReadError('Reading the price took too long, so it may be out of date. Ask again. Nothing was sent.');
  return { network: 'zksys-testnet', chainId: CHAIN_ID, testAssetsOnly: true, executionEnabled: false,
    from: intent.from, to: intent.to, amountIn: intent.amount, expectedOutput: formatUnits(output, outputAsset.decimals), largestAmountIn,
    minimumOutput: formatUnits(minimumOutput(output, 50), outputAsset.decimals), slippageBps: 50,
    priceDifferenceBps: Number((spot - output) * 10_000n / spot), feeBpsPerPool: 30, pools: path.length - 1,
    blockNumber: String(blockNumber), blockTime: new Date(Number(block.timestamp) * 1000).toISOString(), quotedAt: new Date(now()).toISOString(),
    ...(block.quiet && { blockNote: 'This testnet makes a block only when somebody sends a transaction. This block is old but still the newest, and the explorer confirms it, so the price is current.' }),
    gas: 'Not estimated; requires a connected wallet.',
    warning: 'Indicative read-only quote, not a reservation. The website requotes independently; no minimum or transaction is imported from this result.' };
}
