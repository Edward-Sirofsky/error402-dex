// Puts a finished Android app file on the website:  node scripts/to-website.mjs <file.apk>
// It writes public/app of the website: the file itself, which Git ignores, and android.json, which says what can be downloaded.
// Cloudflare Pages takes files of up to 25 MiB, so a larger app is stored in parts. The website sends them as one file again (hosting/app-file.ts).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const PART = 20 * 1024 * 1024, from = process.argv[2], to = fileURLToPath(new URL('../../../packages/wallet-check/public/app/', import.meta.url));
if (!from?.endsWith('.apk')) throw new Error('Give the .apk file that was built.');
const about = JSON.parse(readFileSync(join(dirname(from), 'output-metadata.json'), 'utf8')), one = about.elements[0];
if (about.applicationId !== 'io.error402.wallet' || about.variantName !== 'release' || about.elements.length !== 1) throw new Error('This is not a release of the 402 app.');
const file = readFileSync(from), name = `402-${one.versionName}.apk`; mkdirSync(to, { recursive: true });
for (const old of readdirSync(to)) if (/^402-[\d.]+\.apk(\.\d+)?$/.test(old)) rmSync(join(to, old));
const parts = Math.ceil(file.length / PART); for (let i = 0; i < parts; i++) writeFileSync(join(to, parts === 1 ? name : `${name}.${i + 1}`), file.subarray(i * PART, (i + 1) * PART));
writeFileSync(join(to, 'android.json'), JSON.stringify({ version: one.versionName, build: one.versionCode, file: `/app/${name}`, bytes: file.length, sha256: createHash('sha256').update(file).digest('hex'), parts }, null, 1) + '\n');
console.log(`${name}: ${file.length} bytes in ${parts} ${parts === 1 ? 'part' : 'parts'}`);
