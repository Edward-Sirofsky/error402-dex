import {fileURLToPath} from 'node:url';
import {defineConfig,loadEnv} from 'vite';
import {createAgentEndpoint,ENDPOINT} from '../agent-connector/src/http';
import {createPacksService} from '../packs/src/service';
import {createWallets,WALLET_API} from '../agent-wallet/src/service';
import {COIN_API,coinsApi,createPrices} from '../agent-wallet/src/coins';
import {createStore,type Sql} from '../agent-wallet/src/store';
import {nodeSqlite} from '../agent-wallet/src/node-sqlite';
import {packsApi,serve} from '../packs/src/vite';
import {BATTLE_API,createBattles} from '../battles/src/service';
import {ROOM_API} from '../rumble/src/rules';
import {createRooms} from '../rumble/src/service';
import {createGifts} from '../gifts/src/service';
import {GIFT_API,RIP_API} from '../gifts/src/gift';
import {LIVE_API,liveApi,readLive,type LiveSettings} from '../markets/src/live';
import {CHARTS_API,createCharts} from '../markets/src/charts';
import {createNftInfo,NFT_API} from '../markets/src/nft-info';
import {createRelay,RELAY_API,withKey} from '../markets/src/kyber-relay';
import {createTill,TILL_API} from '../markets/src/till';
import {SPONSOR_API} from '../sponsors/src/rules';
import {createSponsors} from '../sponsors/src/service';
import {PAIR_API} from '../pair/src/pair';
import {createPairs} from '../pair/src/service';
import {SPENT_API} from '../spending/src/rules';
import {createSpending} from '../spending/src/service';
// The website and the agent tools read pack data through one service, so they share its cache.
const packs=createPacksService();
// Practice agent wallets of this computer, in one file that Git ignores. Opened on first use, so a build never creates it.
let database:Promise<Sql>|undefined;
const open=()=>database??=nodeSqlite(fileURLToPath(new URL('../../data/agent-wallet.sqlite',import.meta.url)));
// Main networks are switched on here, so that everything can be tried. On the hosted site they stay off until its settings say otherwise.
// Every payment still needs an approval in the visitor's own wallet. Settings can also be kept in .env.local, which Git ignores.
const env=loadEnv('development',fileURLToPath(new URL('.',import.meta.url)),['LIVE_','SOLANA_FEE','AVALANCHE_FEE','EMBER_GOAL','KYBERSWAP_KEY','COLLECTOR_CRYPT_KEY']);
const live:LiveSettings={LIVE_SWAPS:'solana,avalanche',LIVE_PACKS:'mainnet,devnet',LIVE_SPONSORS:'avalanche',LIVE_APP:'on',...env};
const prices=createPrices();
const wallets=createWallets({packs,prices,store:createStore(open)}),till=createTill({settings:()=>live}),rooms=createRooms({packs,open}),gifts=createGifts({packs,open,bought:till.bought,ended:rooms.ended});
// Local-only UI. The billing proxy points exclusively to the loopback simulation service.
export default defineConfig({plugins:[packsApi(packs),serve('error402-agent-endpoint',ENDPOINT,createAgentEndpoint({packs,agent:wallets.agent,live:()=>readLive(live),get:withKey(()=>live)})),serve('error402-wallet-api',WALLET_API,wallets.api),serve('error402-coins',COIN_API,coinsApi(prices)),serve('error402-battles',BATTLE_API,createBattles({packs,open})),serve('error402-rumble',ROOM_API,rooms),serve('error402-gifts',GIFT_API,gifts.api),serve('error402-rips',RIP_API,gifts.api),serve('error402-kyber',RELAY_API,createRelay({settings:()=>live})),serve('error402-spent',SPENT_API,createSpending({settings:()=>live,open,sale:till.sale}).api),serve('error402-pair',PAIR_API,createPairs({open})),serve('error402-live',LIVE_API,liveApi(()=>live)),serve('error402-till',TILL_API,till.api),serve('error402-charts',CHARTS_API,createCharts()),serve('error402-nft',NFT_API,createNftInfo()),serve('error402-sponsors',SPONSOR_API,createSponsors({settings:()=>live,open,example:true}).api)],server:{host:'127.0.0.1',port:4020,strictPort:true,proxy:{'/api/shorts':{target:'http://127.0.0.1:4022',changeOrigin:true},'/api/ai':{target:'http://127.0.0.1:4022',changeOrigin:true}},fs:{deny:['**/data/**','**/keystore/**','**/.env*','**/*.sqlite','**/*.sqlite-*','**/*.db','**/*.keystore.json']}},build:{sourcemap:false,rolldownOptions:{onwarn(warning,defaultHandler){if(warning.code==='MODULE_LEVEL_DIRECTIVE'&&warning.message.includes('use client'))return;defaultHandler(warning)}}}});
