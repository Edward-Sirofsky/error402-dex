// One way to pay for each network.
import { bitcoinPayments } from '../net/bitcoin';
import { evmPayments } from '../net/evm';
import { solanaGifts } from '../net/nft-solana';
import { SITE } from '../net/site';
import { solanaPayments } from '../net/solana';
export const evmPay = { ethereum: evmPayments('ethereum'), avalanche: evmPayments('avalanche'), zksys: evmPayments('zksys') }, solanaPay = solanaPayments(), solanaGift = solanaGifts(undefined, undefined, SITE), bitcoinPay = bitcoinPayments();
