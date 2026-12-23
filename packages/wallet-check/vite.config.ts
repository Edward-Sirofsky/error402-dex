import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import {createAgentEndpoint,ENDPOINT} from '../agent-connector/src/http';
import {createPacksService} from '../packs/src/service';
import {createWallets,WALLET_API} from '../agent-wallet/src/service';
import {COIN_API,coinsApi,createPrices} from '../agent-wallet/src/coins';
import {createStore,type Sql} from '../agent-wallet/src/store';
import {nodeSqlite} from '../agent-wallet/src/node-sqlite';
import {packsApi,serve} from '../packs/src/vite';
import {BATTLE_API,createBattles} from '../battles/src/service';
import {createGifts} from '../gifts/src/service';
import {GIFT_API,RIP_API} from '../gifts/src/gift';
// The website and the agent tools read pack data through one service, so they share its cache.
const packs=createPacksService();
// Practice agent wallets of this computer, in one file that Git ignores. Opened on first use, so a build never creates it.
let database:Promise<Sql>|undefined;
const open=()=>database??=nodeSqlite(fileURLToPath(new URL('../../data/agent-wallet.sqlite',import.meta.url)));
const prices=createPrices();
const wallets=createWallets({packs,prices,store:createStore(open)}),gifts=createGifts({packs,open});
// Local-only UI. The billing proxy points exclusively to the loopback simulation service.
export default defineConfig({plugins:[packsApi(packs),serve('error402-agent-endpoint',ENDPOINT,createAgentEndpoint({packs,agent:wallets.agent})),serve('error402-wallet-api',WALLET_API,wallets.api),serve('error402-coins',COIN_API,coinsApi(prices)),serve('error402-battles',BATTLE_API,createBattles({packs,open})),serve('error402-gifts',GIFT_API,gifts.api),serve('error402-rips',RIP_API,gifts.api)],server:{host:'127.0.0.1',port:4020,strictPort:true,proxy:{'/api/shorts':{target:'http://127.0.0.1:4022',changeOrigin:true},'/api/ai':{target:'http://127.0.0.1:4022',changeOrigin:true}},fs:{deny:['**/data/**','**/keystore/**','**/.env*','**/*.sqlite','**/*.sqlite-*','**/*.db','**/*.keystore.json']}},build:{sourcemap:false,rolldownOptions:{onwarn(warning,defaultHandler){if(warning.code==='MODULE_LEVEL_DIRECTIVE'&&warning.message.includes('use client'))return;defaultHandler(warning)}}}});
