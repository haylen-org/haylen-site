import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compressDemo, samplePathPattern, verifyDemo } from './demo-artifacts.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

// Haylen keeps its app settings in `haylen.json` at the root of each app folder.
export const appManifest = 'haylen.json';

// The upstream web profile has no shard target, so a release could hold one large
// shard. A demo downloads its later content as it asks for it, and Cloudflare Pages may
// answer a range with the whole shard, so shards of two MiB keep each of those downloads
// small, and far under the 25 MiB file limit, without changing engine sources.
const webShardTargetBytes = 2 * 1024 ** 2;
const webShardTarget = [
  'from haylen.content.content_profile import ContentProfile',
  `ContentProfile.SHARD_TARGETS["web"] = ${webShardTargetBytes}`,
  'from haylen.cli.application import Application',
  'Application.main()',
].join('\n');

// The desktop SDK carries the content tool. Upstream builds it with `player` on macOS
// and with the target of the system on Linux and Windows.
export function desktopSdkTarget(platform = process.platform) {
  const target = { darwin: 'player', linux: 'linux', win32: 'windows' }[platform];
  if (!target) throw new Error(`Unsupported host for native sample builds: ${platform}`);
  return target;
}

// Finds `haylen-content` among the host tools of the installed desktop SDK, by the
// system and architecture names that the Haylen tooling records.
export async function desktopContentTool(engine, platform = process.platform, arch = process.arch) {
  const system = { darwin: 'macos', linux: 'linux', win32: 'windows' }[platform];
  const architecture = { arm64: 'arm64', x64: 'x86_64' }[arch];
  if (!system || !architecture)
    throw new Error(`Unsupported host for native sample content keys: ${platform}/${arch}`);
  const sdk = path.join(engine, 'build/sdk/desktop-release');
  const manifestFile = path.join(sdk, 'haylen-sdk.json');
  if (!existsSync(manifestFile)) throw new Error(`The Haylen desktop SDK was not installed: ${sdk}`);
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  const tool = manifest.hostTools?.find(
    (entry) =>
      entry.name === 'haylen-content' && entry.system === system && entry.architecture === architecture,
  );
  if (!tool) throw new Error(`The Haylen desktop SDK has no content tool for ${system}-${architecture}`);
  const file = path.join(sdk, tool.path);
  if (!existsSync(file)) throw new Error(`Haylen content tool was not generated: ${file}`);
  return file;
}

export function isHaylenCheckout(engine) {
  return ['haylen', 'pyproject.toml', 'tools/haylen'].every((name) => existsSync(path.join(engine, name)));
}

// Runs the Haylen command line through uv from the engine checkout, as its own launcher
// does. A web release build loads the shard target before the command starts.
export function runHaylen(engine, args, { env = process.env, jobs, webRelease = false, json = false } = {}) {
  const entry = webRelease ? ['python', '-c', webShardTarget] : ['haylen'];
  const options = ['--verbose', ...(jobs ? ['--jobs', String(jobs)] : []), ...(json ? ['--json'] : [])];
  const result = spawnSync('uv', ['run', '--project', engine, '--frozen', ...entry, ...options, ...args], {
    cwd: engine,
    env,
    stdio: ['ignore', json ? 'pipe' : 'inherit', 'inherit'],
    encoding: 'utf8',
    maxBuffer: 256 * 1024 ** 2,
  });
  if (result.error || (result.status !== 0 && !json))
    throw new Error(`Haylen failed (${result.error?.message ?? result.status}). Nothing will be published.`);
  if (!json) return null;
  let answer;
  try {
    answer = JSON.parse(result.stdout);
  } catch {
    throw new Error(
      `Haylen did not answer with JSON (exit code ${result.status}). Nothing will be published.`,
    );
  }
  if (!answer.ok)
    throw new Error(
      `Haylen failed: ${answer.error?.message ?? JSON.stringify(answer.error)}. Nothing will be published.`,
    );
  return answer.result;
}

function parseArguments(args) {
  const options = {
    engineDir: null,
    jobs: 3,
    config: 'Release',
    only: [],
    part: null,
    installedSdks: false,
  };
  const names = {
    '--engine-dir': 'engineDir',
    '--jobs': 'jobs',
    '--config': 'config',
    '--only': 'only',
    '--part': 'part',
  };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--installed-sdks') {
      options.installedSdks = true;
      continue;
    }
    if (!(key in names) || !args[i + 1]) throw new Error(`Unknown or incomplete argument: ${key}`);
    const value = args[++i];
    if (key === '--only') options.only.push(value);
    else if (key === '--jobs') options.jobs = Number(value);
    else options[names[key]] = value;
  }
  if (!options.engineDir) throw new Error('Required: --engine-dir /path/to/haylen');
  if (!Number.isInteger(options.jobs) || options.jobs < 1)
    throw new Error('--jobs must be a positive integer');
  if (!['Debug', 'Release'].includes(options.config)) throw new Error('--config must be Debug or Release');
  if (options.part) options.part = parsePart(options.part);
  return options;
}

// Several machines share the samples, each with a part such as `2/5`.
function parsePart(value) {
  const [index, count] = value.split('/').map(Number);
  if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || index > count)
    throw new Error(`--part must be a number of a count, such as 2/5, not ${value}`);
  return { index, count };
}

export function takePart(samples, part) {
  return part ? samples.filter((_, place) => place % part.count === part.index - 1) : samples;
}

export async function discoverSamples(engine, catalogueFile = path.join(root, 'src/data/samples.json')) {
  const samplesDir = path.join(engine, 'samples');
  const metadata = JSON.parse(await readFile(catalogueFile, 'utf8'));
  const discovered = new Map();
  const categories = { apps: 'Apps', games: 'Games', xr: 'XR', cpp: 'C++', tests: 'Tests' };
  for (const entry of await readdir(samplesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const category = categories[entry.name];
    const parent = path.join(samplesDir, entry.name);
    const paths = existsSync(path.join(parent, appManifest))
      ? [entry.name]
      : (await readdir(parent, { withFileTypes: true }))
          .filter((child) => child.isDirectory() && existsSync(path.join(parent, child.name, appManifest)))
          .map((child) => `${entry.name}/${child.name}`);
    for (const slug of paths) {
      if (!category || !samplePathPattern.test(slug))
        throw new Error(`New sample requires a supported category/path: ${slug}`);
      const app = JSON.parse(await readFile(path.join(samplesDir, slug, appManifest), 'utf8'));
      if (typeof app.name !== 'string' || !app.name.trim()) throw new Error(`Missing sample name: ${slug}`);
      const existing = metadata.find((sample) => sample.path === slug);
      discovered.set(slug, {
        ...existing,
        path: slug,
        name: app.name,
        category,
        description:
          existing?.description ||
          app.description ||
          `${app.name}: explore this ${category.toLowerCase()} sample built with Haylen.`,
        cover: existing?.cover || 'engine',
      });
    }
  }
  if (!discovered.size) throw new Error('No sample apps discovered in the engine checkout');
  const ordered = [
    ...metadata.filter((sample) => discovered.has(sample.path)).map((sample) => discovered.get(sample.path)),
    ...[...discovered.values()].filter((sample) => !metadata.some((item) => item.path === sample.path)),
  ];
  await writeFile(catalogueFile, JSON.stringify(ordered, null, 2) + '\n');
  return ordered;
}

// Public demo releases use disposable keys under `.cache/sample-keys/`. With
// HAYLEN_KEYS_DIR set, the Haylen tooling never creates keys itself.
async function createSampleKeys(engine, samples) {
  const tool = await desktopContentTool(engine);
  const keys = path.join(root, '.cache/sample-keys');
  for (const sample of samples) {
    const app = JSON.parse(await readFile(path.join(engine, 'samples', sample.path, appManifest), 'utf8'));
    if (!/^[a-zA-Z0-9]+(?:\.[a-zA-Z0-9-]+)+$/.test(app.identifier))
      throw new Error(`Invalid app identifier: ${sample.path}`);
    const directory = path.join(keys, app.identifier);
    if (existsSync(path.join(directory, 'keys.json'))) continue;
    const result = spawnSync(tool, ['keys', 'create', directory, '--identifier', app.identifier], {
      cwd: engine,
      stdio: 'inherit',
    });
    if (result.error || result.status !== 0)
      throw new Error(
        `Could not create disposable public sample keys: ${sample.path} (${result.error?.message ?? `exit code ${result.status}`})`,
      );
  }
  return keys;
}

function checkInstalledSdks(engine) {
  for (const name of ['web-release', 'desktop-release'])
    if (!existsSync(path.join(engine, 'build/sdk', name, 'haylen-sdk.json')))
      throw new Error(`The Haylen SDK ${name} is not installed in ${engine}.`);
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const engine = await realpath(options.engineDir);
  const output = path.join(root, '.cache/web-demos');
  const staging = path.join(root, '.cache/web-demos-staging');
  if (!isHaylenCheckout(engine)) throw new Error(`Not a Haylen checkout: ${engine}`);
  const samples = await discoverSamples(engine);
  const only = new Set(options.only);
  for (const slug of only)
    if (!samples.some((sample) => sample.path === slug)) throw new Error(`Unknown sample: ${slug}`);
  const chosen = takePart(
    only.size ? samples.filter((sample) => only.has(sample.path)) : samples,
    options.part,
  );
  await rm(output, { force: true, recursive: true });
  await rm(staging, { force: true, recursive: true });
  await mkdir(staging, { recursive: true });
  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: engine, encoding: 'utf8' });
  const manifest = {
    schemaVersion: 1,
    engineRevision: revision.status === 0 ? revision.stdout.trim() : null,
    configuration: options.config,
    shardTargetBytes: options.config === 'Release' ? webShardTargetBytes : null,
    samples: {},
  };

  // Apps never compile the engine. The web SDK carries the player and the Emscripten
  // package that release runtimes link, and protected releases need the content tool
  // of the desktop SDK of this machine. With `--installed-sdks` both are already in the checkout.
  const jobs = options.jobs;
  if (options.installedSdks) checkInstalledSdks(engine);
  else runHaylen(engine, ['sdk', 'build', '--target', 'web', '--config', 'Release'], { jobs });
  let buildEnv = process.env;
  if (options.config === 'Release') {
    if (!options.installedSdks)
      runHaylen(engine, ['sdk', 'build', '--target', desktopSdkTarget(), '--config', 'Release'], { jobs });
    if (!process.env.HAYLEN_KEYS_DIR)
      buildEnv = { ...process.env, HAYLEN_KEYS_DIR: await createSampleKeys(engine, chosen) };
  }

  // Every sample builds before the first failure ends the run, so one run names every sample to fix.
  const failures = [];
  for (const sample of chosen) {
    try {
      const app = await realpath(path.join(engine, 'samples', sample.path));
      console.log(`\nBuilding ${sample.path}`);
      // Python belongs to the upstream Haylen tooling. The website uses only Node.js.
      const built = runHaylen(engine, ['app', 'build', app, '--target', 'web', '--config', options.config], {
        env: buildEnv,
        jobs,
        json: true,
        webRelease: options.config === 'Release',
      });
      const source = built?.product?.path;
      if (typeof source !== 'string' || !path.isAbsolute(source) || !existsSync(source))
        throw new Error(`Haylen reported no site folder for ${sample.path}`);
      if (built.verification?.passed !== true)
        throw new Error(`Haylen did not verify the web build of ${sample.path}`);
      const destination = path.join(staging, sample.path);
      await mkdir(path.dirname(destination), { recursive: true });
      await cp(source, destination, { recursive: true, force: false, errorOnExist: true });
      await compressDemo(destination);
      await verifyDemo(destination);
      manifest.samples[sample.path] = { available: true, name: sample.name };
      console.log(`Verified ${sample.path}/index.html and WebAssembly assets`);
    } catch (error) {
      failures.push(`${sample.path}: ${error.message}`);
      console.error(failures.at(-1));
    }
  }
  if (failures.length) throw new Error(`${failures.length} samples failed.\n${failures.join('\n')}`);
  await writeFile(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await rename(staging, output);
  console.log(`\nWebAssembly builds ready: ${chosen.length}/${chosen.length}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Web demos: ${error.message}`);
    process.exitCode = 1;
  });
}
