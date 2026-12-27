// For whoever runs this website, on their own computer only: #fee-accounts shows where our Solana fees go, and opens what is missing.
import { useEffect, useState } from 'react';
import { SOL } from '../../../markets/src/jupiter';
import { SOLANA_RPC, solanaNode } from '../../../markets/src/sol-rpc';
import { land } from '../../../markets/src/sol-send';
import { SwapError } from '../../../markets/src/types';
import { brief, CoinIcon, useSheet } from './CoinPicker';
import { solana, type Wallet } from './engines';
import { openAccounts, spots, type Spot } from './fee-accounts';

const node = solanaNode(SOLANA_RPC.mainnet), NAMES: Record<string, string> = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT', [SOL.id]: 'SOL' };
export default function FeeAccounts({ receiver, wallet, onConnect, onClose }: { receiver: string | null; wallet: Wallet | null; onConnect: () => void; onClose: () => void }) {
  const box = useSheet(onClose), [list, setList] = useState<Spot[] | null>(null), [cost, setCost] = useState(0), [coins, setCoins] = useState(solana.first), [step, setStep] = useState(''), [problem, setProblem] = useState('');
  const look = async () => { if (receiver) try { const [found, rent] = await Promise.all([spots(receiver, node), node.rent()]); setList(found); setCost(Number(rent) / 1e9); setProblem(''); } catch { setProblem('The Solana network did not answer.'); } };
  useEffect(() => { void look(); void solana.popular().then(setCoins, () => {}); }, [receiver]);
  const missing = list?.filter(s => !s.open) ?? [], sign = wallet?.chain === 'solana' && !wallet.phone ? wallet.sign : null;
  const open = async () => {
    if (!receiver || !wallet || !sign || step) return; setProblem('');
    try {
      setStep('Checking…'); const made = await openAccounts({ payer: wallet.address, receiver, missing, node, blockhash: await node.latest(), sign: async t => { setStep('Approve in your wallet…'); return (await sign([t], 'solana:mainnet'))[0]!; } });
      setStep('Opening…'); await land({ url: SOLANA_RPC.mainnet, node, signed: made.base64, id: made.id, blockhash: made.blockhash }); await look();
    } catch (error) { setProblem(error instanceof SwapError ? error.message : 'Something went wrong before anything was sent. Try again.'); if (error instanceof SwapError && error.sent) setTimeout(() => void look(), 15_000); } finally { setStep(''); }
  };
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet m-small" ref={box} role="dialog" aria-modal="true" aria-label="Your Solana fees" tabIndex={-1}>
    <header><h3>Your Solana fees</h3><button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
    {!receiver ? <p className="m-note">Set SOLANA_FEE first.</p> : <><div className="m-wallet"><span><small>They go to</small><strong className="m-address">{receiver}</strong></span></div>
      <ul className="m-list">{(list ?? []).map(s => <li key={s.mint} className="m-spot"><CoinIcon coin={coins.find(c => c.id === s.mint) ?? { ...SOL, symbol: NAMES[s.mint]!, icon: null }}/><span><strong>{NAMES[s.mint]}</strong><small>{brief(s.address)}</small></span><em data-open={s.open}>{s.open ? 'Ready' : 'Not open yet'}</em></li>)}</ul>
      {list && !missing.length ? <p className="m-ready" role="status">All set. Your fees arrive here.</p> : list && <button className="g-action" disabled={!!step} data-busy={!!step} onClick={() => sign ? void open() : onConnect()}>{step || (sign ? `Open ${missing.length === 1 ? 'it' : missing.length === 2 ? 'both' : `all ${missing.length}`} for about ${(cost * missing.length).toFixed(4)} SOL` : 'Connect wallet')}</button>}
      {list && missing.length > 0 && <p className="m-note">Any of your wallets can pay this.</p>}
      {list && <p className="m-note">Leave them open in your wallet, even while they are empty. Closing one stops the fees in that coin.</p>}</>}
    {problem && <p className="m-error" role="alert">{problem}</p>}
  </div></div>;
}
