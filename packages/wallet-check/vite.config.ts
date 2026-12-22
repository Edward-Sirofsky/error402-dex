import {defineConfig} from 'vite';
import {createAgentEndpoint,ENDPOINT} from '../agent-connector/src/http';
import {createPacksService} from '../packs/src/service';
import {packsApi,serve} from '../packs/src/vite';
// The website and the agent tools read pack data through one service, so they share its cache.
const packs=createPacksService();
// Local-only UI. The billing proxy points exclusively to the loopback simulation service.
export default defineConfig({plugins:[packsApi(packs),serve('error402-agent-endpoint',ENDPOINT,createAgentEndpoint({packs}))],server:{host:'127.0.0.1',port:4020,strictPort:true,proxy:{'/api/shorts':{target:'http://127.0.0.1:4022',changeOrigin:true},'/api/ai':{target:'http://127.0.0.1:4022',changeOrigin:true}},fs:{deny:['**/data/**','**/keystore/**','**/.env*','**/*.sqlite','**/*.sqlite-*','**/*.db','**/*.keystore.json']}},build:{sourcemap:false,rolldownOptions:{onwarn(warning,defaultHandler){if(warning.code==='MODULE_LEVEL_DIRECTIVE'&&warning.message.includes('use client'))return;defaultHandler(warning)}}}});
