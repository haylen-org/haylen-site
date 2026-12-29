import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { filesUnder } from './demo-artifacts.mjs';
import { runtimeNames, verifyPlayer, shaderFolder } from './playground-runtime.mjs';
import { buildPlaygroundExamples } from './playground-examples.mjs';

// Checks a staged player and copies it into the site. Answers the engine revision it came from.
async function publishPlayer(source, target) {
  const wasm = await verifyPlayer(source);
  const manifest = JSON.parse(await readFile(path.join(source, 'manifest.json'), 'utf8'));
  const digest = createHash('sha256').update(wasm).digest('hex');
  if (
    manifest.schemaVersion !== 1 ||
    manifest.sha256 !== digest ||
    (manifest.engineRevision !== null && !/^[a-f0-9]{40}$/.test(manifest.engineRevision))
  )
    throw new Error('Invalid playground player provenance');
  await mkdir(target, { recursive: true });
  for (const name of [...runtimeNames, 'manifest.json'])
    await cp(path.join(source, name), path.join(target, name));
  await cp(path.join(source, shaderFolder), path.join(target, shaderFolder), { recursive: true });
  return manifest.engineRevision;
}

export async function buildPlayground(root, dist, origin, samples, pictures) {
  const source = path.join(root, '.cache/web-player');
  const dynamicSource = path.join(root, '.cache/web-player-dynamic');
  const available = existsSync(source);
  const engineParts = available && existsSync(dynamicSource);
  if (!available && process.env.HAYLEN_REQUIRE_PLAYGROUND_RUNTIME === '1')
    throw new Error(
      'Production requires the editable Haylen playground player. Run npm run playground:runtime.',
    );
  let playerRevision = null;
  if (available) {
    playerRevision = await publishPlayer(source, path.join(dist, 'playground/runtime'));
  }
  if (engineParts) {
    const revision = await publishPlayer(dynamicSource, path.join(dist, 'playground/dynamic-runtime'));
    if (revision !== playerRevision)
      throw new Error('The two playground players come from different engine revisions. Stage them again.');
  }
  // The editor is a module, while the frame host is a classic script, so the import map of the
  // web parts of plugins comes before any module of the frame loads.
  const bundles = await Promise.all(
    [
      { entryPoints: { editor: 'src/playground/editor.mjs' }, format: 'esm' },
      { entryPoints: { 'runtime-host': 'src/playground/runtime.mjs' }, format: 'iife' },
    ].map((entry) =>
      build({
        ...entry,
        absWorkingDir: root,
        outdir: path.join(dist, 'playground'),
        bundle: true,
        minify: true,
        target: ['chrome111', 'firefox128', 'safari16.4'],
        legalComments: 'external',
        metafile: true,
      }),
    ),
  );
  const examples = await buildPlaygroundExamples(dist, origin, samples, pictures, playerRevision);
  // Keep MIT notices with the static bundle, including transitive editor packages.
  const packages = [
    ...new Set(
      bundles
        .flatMap((bundle) => Object.keys(bundle.metafile.inputs))
        .flatMap((file) => {
          const match = file.match(/(?:^|\/)node_modules\/(@[^/]+\/[^/]+|[^/]+)/);
          return match ? [match[1]] : [];
        }),
    ),
  ].sort();
  const notices = [];
  for (const name of packages) {
    let license;
    for (const filename of ['LICENSE', 'LICENSE.txt'])
      if (existsSync(path.join(root, 'node_modules', name, filename))) {
        license = await readFile(path.join(root, 'node_modules', name, filename), 'utf8');
        break;
      }
    if (!license) throw new Error(`Missing browser dependency license: ${name}`);
    notices.push(`${name}\n${license}`);
  }
  await writeFile(path.join(dist, 'licenses/playground.txt'), notices.join('\n\n'));
  return { available, engineParts, examples };
}

export async function buildOfflineCache(dist, available, examples) {
  const paths = [
    '/playground/',
    '/assets/site.css',
    '/assets/main.js',
    '/favicon.svg',
    '/assets/brand/logo.svg',
  ];
  // The example projects live under `/examples/` and their pictures beside the gallery's.
  for (const example of examples.projects) paths.push(example.archive);
  for (const image of new Set(examples.projects.map((example) => example.image)))
    if (!paths.includes(image)) paths.push(image);
  for await (const file of filesUnder(path.join(dist, 'playground'))) {
    const relative = path.relative(dist, file).split(path.sep).join('/');
    if (relative === 'playground/index.html' || relative.endsWith('.LEGAL.txt')) continue;
    // Few projects need the player of engine parts, so it downloads only when one runs.
    if (relative.startsWith('playground/dynamic-runtime/')) continue;
    paths.push('/' + (relative === 'playground/runtime.html' ? 'playground/runtime' : relative));
  }
  paths.sort();
  const hash = createHash('sha256');
  for (const url of paths) {
    hash.update(url);
    hash.update(
      await readFile(
        path.join(
          dist,
          url === '/playground/'
            ? 'playground/index.html'
            : url === '/playground/runtime'
              ? 'playground/runtime.html'
              : url.slice(1),
        ),
      ),
    );
  }
  const version = hash.digest('hex').slice(0, 20);
  await writeFile(
    path.join(dist, 'playground/sw.js'),
    `// Generated from the complete static playground. Never cache native sample folders.
const CACHE = 'haylen-playground-${version}';
const ASSETS = ${JSON.stringify(paths)};
const READY = ${available};
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    for (const url of ASSETS) {
      const response = await fetch(new Request(url, {cache: 'reload'}));
      if (!response.ok) throw new Error('Offline asset failed: ' + url);
      await cache.put(url, response);
    }
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('haylen-playground-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data?.type === 'activate-update') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'status') event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const complete = (await Promise.all(ASSETS.map(url => cache.match(url)))).every(Boolean);
    event.ports[0]?.postMessage({ready: READY && complete});
  })());
});
// The preview frame serves the files of the web parts of the plugins of its project, which stay in
// the page, so a web module imports the files of its folder by relative addresses.
const PLUGIN_FILES = '/playground/plugin-files/';
const PLUGIN_FILE_TIMEOUT = 5000;
const TYPES = {js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain'};
async function pluginFile(event, url) {
  const client = await self.clients.get(event.clientId);
  if (!client) return new Response('The preview that asked for this plugin file has ended.', {status: 404});
  const channel = new MessageChannel();
  const answer = new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), PLUGIN_FILE_TIMEOUT);
    channel.port1.onmessage = ({data}) => { clearTimeout(timer); resolve(data); };
  });
  client.postMessage({type: 'haylen-plugin-file', path: decodeURIComponent(url.pathname.slice(PLUGIN_FILES.length))}, [channel.port2]);
  const data = await answer;
  channel.port1.close();
  if (!data) return new Response('The preview did not answer for this plugin file.', {status: 504});
  if (!data.bytes) return new Response('The plugin has no such file.', {status: 404});
  const type = TYPES[url.pathname.split('.').pop().toLowerCase()] ?? 'application/octet-stream';
  return new Response(data.bytes, {headers: {'Content-Type': type, 'Cache-Control': 'no-store'}});
}
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === self.location.origin && url.pathname.startsWith(PLUGIN_FILES)) {
    event.respondWith(pluginFile(event, url));
    return;
  }
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !ASSETS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(url.pathname);
    try {
      const response = await fetch(new Request(event.request, {cache: 'no-cache'}));
      return response.status < 500 || !saved ? response : saved;
    } catch (error) {
      if (saved) return saved;
      throw error;
    }
  })());
});
`,
  );
}
