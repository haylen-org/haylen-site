import { readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

export const samplePathPattern = /^(?:(?:apps|games|xr|cpp)\/[a-z0-9-]+|tests)$/;
export const maxAssetBytes = 25 * 1024 * 1024;
export const wasmFile = 'haylen.wasm';
export const compressedWasmFile = wasmFile + '.gz';
const compress = promisify(gzip);
const decompress = promisify(gunzip);

export async function readWasm(file) {
  const stored = await readFile(file);
  const bytes = file.endsWith('.wasm.gz') ? await decompress(stored) : stored;
  if (!WebAssembly.validate(bytes)) throw new Error(`Invalid WebAssembly module: ${file}`);
  return bytes;
}

export async function writeCompressedWasm(source, destination) {
  const bytes = await compress(await readWasm(source));
  if (bytes.length > maxAssetBytes)
    throw new Error(`Compressed WebAssembly module exceeds the Pages 25 MiB limit: ${destination}`);
  await writeFile(destination, bytes);
  return bytes.length;
}

export async function compressDemo(directory) {
  const filename = path.join(directory, 'config.json');
  const config = JSON.parse(await readFile(filename, 'utf8'));
  if (config.wasmEncoding !== 'identity' || !Number.isInteger(config.sizes?.[wasmFile]))
    throw new Error(`The web demo loader does not declare an uncompressed runtime: ${filename}`);
  const original = path.join(directory, wasmFile);
  const size = await writeCompressedWasm(original, path.join(directory, compressedWasmFile));
  delete config.sizes[wasmFile];
  config.sizes[compressedWasmFile] = size;
  config.wasmEncoding = 'gzip';
  await writeFile(filename, JSON.stringify(config, null, 2) + '\n');
  await unlink(original);
}

export async function* filesUnder(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not deployable: ${file}`);
    if (entry.isDirectory()) yield* filesUnder(file);
    else if (entry.isFile()) yield file;
    else throw new Error(`Unsupported file type: ${file}`);
  }
}

export async function verifyDemo(directory) {
  const html = path.join(directory, 'index.html');
  if (!(await stat(html)).isFile()) throw new Error(`Missing demo entry point: ${html}`);
  let modules = 0;
  for await (const file of filesUnder(directory)) {
    const { size } = await stat(file);
    if (size > maxAssetBytes) throw new Error(`Cloudflare Pages 25 MiB asset limit exceeded: ${file}`);
    if (!file.endsWith('.wasm') && !file.endsWith('.wasm.gz')) continue;
    await readWasm(file);
    modules++;
  }
  if (!modules) throw new Error(`No WebAssembly module in ${directory}`);
}

const transparentBackground = '<style>html,body{background:#111827!important}</style>';

// Upstream names every file of a release by an address with the digest of its content. The site
// ships the module compressed and changes `config.json`, so both take an address of their own,
// which the page names twice, for its loader and for the preload of the browser.
async function writeAddresses(directory, config) {
  const address = (name, bytes) =>
    `${name}?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`;
  if (config.addresses) {
    const module = await readFile(path.join(directory, compressedWasmFile));
    delete config.addresses[wasmFile];
    config.addresses[compressedWasmFile] = address(compressedWasmFile, module);
  }
  const text = JSON.stringify(config, null, 2) + '\n';
  await writeFile(path.join(directory, 'config.json'), text);

  const index = path.join(directory, 'index.html');
  const html = await readFile(index, 'utf8');
  const reference = /"config\.json(?:\?v=[a-f0-9]+)?"/g;
  if (!html.includes('data-config="config.json'))
    throw new Error(`The page of the demo names no config.json: ${index}`);
  await writeFile(index, html.replace(reference, `"${address('config.json', text)}"`));
}

// Every Haylen web site, Lua or C++, has the upstream loader and its `config.json`. The
// runtime would stream content shards by byte range, but Cloudflare Pages answers ranges
// of uncached `.hpak` files with the whole file, which the runtime refuses. So the loader
// downloads every shard of the release before startup, as it does for the app domain,
// and no range request is made. Transparent apps also get a dark page background.
export async function prepareStaticDemo(directory) {
  const filename = path.join(directory, 'config.json');
  if (!existsSync(filename)) throw new Error(`The upstream web loader changed; missing ${filename}`);
  const config = JSON.parse(await readFile(filename, 'utf8'));
  if (!config.sizes || typeof config.sizes !== 'object')
    throw new Error(`Invalid Haylen loader configuration: ${filename}`);
  if (config.release) {
    if (!Array.isArray(config.release.files))
      throw new Error(`Invalid Haylen release configuration: ${filename}`);
    const content = path.join(directory, 'app');
    const files = [];
    for await (const file of filesUnder(content)) {
      const name = path.relative(content, file).split(path.sep).join('/');
      if (!/^(?:[a-f0-9]+\.hpak|(?:app|content)\.hmanifest)$/.test(name))
        throw new Error(`Unexpected protected release file: ${name}`);
      files.push(name);
      config.sizes[`app/${name}`] = (await stat(file)).size;
    }
    for (const name of ['app.hmanifest', 'content.hmanifest', ...config.release.files])
      if (!files.includes(name))
        throw new Error(`Incomplete Haylen protected release: ${directory} (${name})`);
    config.release.files = files.sort();
  }
  await writeAddresses(directory, config);
  if (config.transparent) {
    const index = path.join(directory, 'index.html');
    const html = await readFile(index, 'utf8');
    await writeFile(
      index,
      html.replace(transparentBackground, '').replace('</head>', `${transparentBackground}</head>`),
    );
  }
}
