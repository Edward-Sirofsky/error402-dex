// What the browser lets this extension do. Every address is listed by hand: it cannot read other websites and cannot talk to
// any server that is not here.
const SITE = 'https://beta.error402.io', TEST = 'http://localhost:4020';
const SERVERS = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://api.avax.network', 'https://rpc-zk.tanenbaum.io', 'https://solana-rpc.publicnode.com', 'https://solana.mainnet.jup.ag', 'https://api.jup.ag', 'https://lite-api.jup.ag', 'https://aggregator-api.kyberswap.com', 'https://ks-setting.kyberswap.com', 'https://mempool.space', 'https://blockstream.info', 'https://coins.llama.fi', 'https://api.geckoterminal.com', 'https://api.kraken.com',
  // Which NFTs an address has, and the open archives where many of them keep their details.
  'https://glacier-api.avax.network', 'https://api.routescan.io', 'https://ipfs.filebase.io', 'https://arweave.net', 'https://*.arweave.net'];
const PICTURES = ['https://raw.githubusercontent.com/trustwallet/', 'https://raw.githubusercontent.com/ava-labs/', 'https://static.datapi.jup.ag', 'https://storage.googleapis.com/ks-setting-1d682dca/', 'https://assets.coingecko.com/coins/', 'https://coin-images.coingecko.com/coins/',
  // Turns whatever an NFT's maker put up into a plain picture, and keeps the owner's address from them.
  'https://wsrv.nl'];
export function manifest({ version, test }) {
  const sites = test ? [SITE, TEST] : [SITE], icons = Object.fromEntries([16, 32, 48, 128].map(n => [n, `icons/${n}.png`]));
  return {
    manifest_version: 3, name: test ? '402 Wallet (test)' : '402 Wallet by error402', short_name: '402', version, minimum_chrome_version: '120',
    description: 'Your own wallet for Bitcoin, Ethereum, Solana and Avalanche. Send, receive and swap. Only you hold the keys.', homepage_url: SITE,
    icons, action: { default_popup: 'index.html', default_title: '402 Wallet', default_icon: icons },
    background: { service_worker: 'background.js', type: 'module' },
    content_scripts: [{ matches: sites.map(s => `${s}/*`.replace(':4020', '')), js: ['site.js'], run_at: 'document_start', all_frames: false }],
    permissions: ['storage', 'alarms'], host_permissions: sites.map(s => `${s}/*`.replace(':4020', '')),
    content_security_policy: { extension_pages: [`default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `font-src 'self'`, `img-src 'self' data: ${PICTURES.join(' ')}`, `connect-src 'self' ${[...sites, ...SERVERS].join(' ')}`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`].join('; ') },
  };
}
