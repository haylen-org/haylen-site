import { cp, mkdir, readdir, readFile, rename, rm, lstat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compressedWasmFile,
  maxAssetBytes,
  readWasm,
  wasmFile,
  writeCompressedWasm,
} from './demo-artifacts.mjs';

// The player in both of its hostings: `haylen.js` holds the engine with the page side for the
// page mode, and `haylen-page.js` with `haylen-worker.js` start the same engine in a dedicated
// worker for the Worker mode, which the playground uses where the browser offers it.
const runtimeScripts = [
  'haylen.js',
  'haylen-page.js',
  'haylen-worker.js',
  'haylen-audio-worklet.js',
  'haylen-content-store.js',
];
export const runtimeNames = [...runtimeScripts, compressedWasmFile];

// The shader packages of 3D, which the player downloads from this folder next to its scripts the
// first time a project draws in 3D.
export const shaderFolder = 'haylen-shaders';

// Version 6 of the editor contract in each script: the requests that the playground sends, the
// page fields it sets and the Worker mode with its heartbeat and its end. The patterns hold for
// the minified Release runtime too.
const editorContract = {
  'haylen.js': [
    /\bkProtocol\s*=\s*6\b/,
    /\bhello\s*\(/,
    /\bedit\s*\(/,
    /\bapplyChanges\s*\(/,
    /\bpause\s*\(/,
    /\bresume\s*\(/,
    /\bconsole\s*\(/,
    /\binspect\s*\(/,
    /\bloadZip\s*\(/,
    /\bplugins\s*\(/,
    /\bsetLogPoints\s*\(/,
    /\bwatchErrors\s*\(/,
    /\berrorStack\s*\(/,
    /\bscopes\s*\(/,
    /\bvariables\s*\(/,
    /\bevaluate\s*\(/,
    /\bprojectBudget\b/,
    /\bstorageNamespace\b/,
    /\bonStats\b/,
    /\bonLogPoint\b/,
  ],
  'haylen-page.js': [
    /\bprotocol\s*=\s*6\b/,
    /\bheartbeat\s*\(/,
    /\bterminate\s*\(/,
    /\bruntimeUrl\b/,
    /\bonLogPoint\b/,
  ],
  'haylen-worker.js': [/\bimportScripts\b/],
};

export async function verifyPlayer(directory) {
  for (const name of runtimeNames) {
    const file = path.join(directory, name);
    const info = await lstat(file);
    if (!info.isFile() || info.size === 0 || info.size > maxAssetBytes)
      throw new Error(`Invalid player artifact: ${name}`);
  }
  const shaders = await readdir(path.join(directory, shaderFolder), { withFileTypes: true });
  if (!shaders.length) throw new Error('The player has no shader packages of 3D');
  for (const entry of shaders) {
    const { size } = await lstat(path.join(directory, shaderFolder, entry.name));
    if (!entry.isFile() || size === 0 || size > maxAssetBytes)
      throw new Error(`Invalid player artifact: ${shaderFolder}/${entry.name}`);
  }
  for (const [name, markers] of Object.entries(editorContract)) {
    const js = await readFile(path.join(directory, name), 'utf8');
    for (const marker of markers)
      if (!marker.test(js))
        throw new Error(
          `The player of the web SDK lacks ${marker.source} in ${name}. Build the web SDK from the current Haylen sources with "haylen sdk build --target web".`,
        );
  }
  return readWasm(path.join(directory, compressedWasmFile));
}

// The web SDK names the folder of a prebuilt player in the files of each slice: the static one, and
// the dynamic one, which loads the engine parts of plugins and which an SDK holds once
// `haylen sdk build --target web --dynamic-runtime` added it.
async function webPlayers(engine) {
  const sdk = path.join(engine, 'build/sdk/web-release');
  const manifestFile = path.join(sdk, 'haylen-sdk.json');
  if (!existsSync(manifestFile))
    throw new Error(
      `The Haylen web SDK was not installed. Run "haylen sdk build --target web" in ${engine}.`,
    );
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  if (manifest.port !== 'web' || manifest.configuration !== 'Release')
    throw new Error('The Haylen web SDK is not a Release build of the web port');
  const folder = (linkage) => {
    const slice = manifest.slices?.find((entry) => entry.system === 'web' && entry.linkage === linkage);
    return typeof slice?.files?.player === 'string' ? path.join(sdk, slice.files.player) : null;
  };
  if (!folder('static')) throw new Error('The Haylen web SDK has no player');
  return { player: folder('static'), dynamicPlayer: folder('dynamic'), sdkRevision: manifest.revision };
}

async function stagePlayer(engine, source, sdkRevision, target) {
  const staging = target + '-staging';
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  for (const name of runtimeScripts)
    await cp(path.join(source, name), path.join(staging, name), { dereference: false });
  await cp(path.join(source, shaderFolder), path.join(staging, shaderFolder), {
    recursive: true,
    dereference: false,
  });
  await writeCompressedWasm(path.join(source, wasmFile), path.join(staging, compressedWasmFile));
  const wasm = await verifyPlayer(staging);
  const git = existsSync(path.join(engine, '.git'))
    ? spawnSync('git', ['-C', engine, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
    : null;
  if (git && (git.error || git.status !== 0))
    throw new Error(`Could not identify the engine revision: ${git.error?.message || git.stderr.trim()}`);
  const revision = git?.status === 0 ? git.stdout.trim() : null;
  if (revision && !/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid engine revision');
  if (!/^[a-f0-9]{64}$/.test(sdkRevision ?? '')) throw new Error('Invalid web SDK revision');
  const sha256 = createHash('sha256').update(wasm).digest('hex');
  await writeFile(
    path.join(staging, 'manifest.json'),
    JSON.stringify({ schemaVersion: 1, engineRevision: revision, sdkRevision, sha256 }, null, 2) + '\n',
  );
  await rm(target, { recursive: true, force: true });
  await rename(staging, target);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--engine-dir')
    throw new Error('Use --engine-dir <Haylen checkout with an installed web SDK>');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const engine = path.resolve(args[1]);
  const { player, dynamicPlayer, sdkRevision } = await webPlayers(engine);
  const dynamicTarget = path.join(root, '.cache/web-player-dynamic');
  await stagePlayer(engine, player, sdkRevision, path.join(root, '.cache/web-player'));
  if (dynamicPlayer) await stagePlayer(engine, dynamicPlayer, sdkRevision, dynamicTarget);
  else await rm(dynamicTarget, { recursive: true, force: true });
  console.log(
    dynamicPlayer
      ? 'Staged the editable Haylen web player and the one that loads the engine parts of plugins.'
      : 'Staged the editable Haylen web player. The web SDK has no dynamic player, so the playground runs plugins without their engine parts.',
  );
}
