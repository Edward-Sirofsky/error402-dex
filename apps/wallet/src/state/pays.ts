// One way to pay for each network.
import { bitcoinPayments } from '../net/bitcoin';
import { evmPayments } from '../net/evm';
import { solanaPayments } from '../net/solana';
export const evmPay = { ethereum: evmPayments('ethereum'), avalanche: evmPayments('avalanche'), zksys: evmPayments('zksys') }, solanaPay = solanaPayments(), bitcoinPay = bitcoinPayments();
