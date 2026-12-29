import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeQR } from 'qr';
import { pack } from '../src/playground/archive.mjs';
import { Project } from '../src/playground/project.mjs';
import { filesUnder } from './demo-artifacts.mjs';
import { samplePicture } from './picture-addresses.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const examplesSource = path.join(root, '.cache/playground-examples');

// Every Lua sample of the catalogue is a Playground example unless the catalogue gives the
// reason it cannot be one.
export function exampleSamples(samples) {
  return samples.filter((sample) => !sample.playgroundExclusion);
}

function git(engine, args) {
  const result = spawnSync('git', ['-C', engine, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 });
  if (result.error || result.status !== 0)
    throw new Error(
      `Git could not read the Haylen checkout: ${result.error?.message || result.stderr.trim()}`,
    );
  return result.stdout;
}

// The tracked files under a folder of the engine checkout, relative to that folder, so no
// file that Git ignores, such as the state of a file browser, reaches an example.
function trackedFiles(engine, folder) {
  const prefix = path.relative(engine, folder).split(path.sep).join('/') + '/';
  return git(engine, ['ls-files', '-z', '--', prefix])
    .split('\0')
    .filter(Boolean)
    .map((file) => file.slice(prefix.length));
}

// A Haylen package carries `haylen.json`, the Lua modules under `source/`, the assets under
// `content/` and, for every plugin that `haylen.json` lists, its `plugin.json` and `source/`.
// The playground also runs the web part of a plugin, so an example carries the folder of its web
// module and the scripts of the plugin folder that it adds to the page.
function packageFiles(engine, sample, app) {
  const folder = path.join(engine, 'samples', sample.path);
  const sampleFiles = trackedFiles(engine, folder);
  const included = includedShaders(
    folder,
    sampleFiles.filter((file) => shaderSource.test(file)),
  );
  const files = sampleFiles
    .filter((file) => file === 'haylen.json' || /^(?:source|content)\//.test(file))
    .flatMap((file) =>
      shaderSource.test(file)
        ? compiledShader(engine, sample, file, included)
        : [[file, path.join(folder, file)]],
    );
  for (const [id, entry] of Object.entries(app.plugins ?? {})) {
    if (entry.git)
      throw new Error(`The plugin ${id} of ${sample.path} comes from Git, which an example cannot hold.`);
    const plugin = path.resolve(folder, entry.path ?? path.join('plugins', id));
    const tracked = trackedFiles(engine, plugin);
    if (!tracked.includes('plugin.json'))
      throw new Error(`The plugin ${id} of ${sample.path} has no plugin.json.`);
    const web = webFiles(JSON.parse(readFileSync(path.join(plugin, 'plugin.json'), 'utf8')));
    const pluginFiles = tracked.filter(
      (file) => file === 'plugin.json' || file.startsWith('source/') || web(file),
    );
    for (const file of pluginFiles) files.push([`plugins/${id}/${file}`, path.join(plugin, file)]);
  }
  return files;
}

// The player loads compiled shaders alone, so an example carries the one that the web build of the
// sample made in place of its source. A checkout without that build stages the example without the
// shader, which is enough for the checks of the site and never for production.
const shaderSource = /^content\/shaders\/.+\.glsl$/;

function compiledShader(engine, sample, file, included) {
  const apps = path.join(engine, 'build/apps');
  const name = file.replace(/\.glsl$/, '.shader');
  const builds = (existsSync(apps) ? readdirSync(apps) : [])
    .filter((folder) => folder.replace(/-[0-9a-f]+$/, '') === path.basename(sample.path))
    .map((folder) => path.join(apps, folder, 'imported', name))
    .filter((compiled) => existsSync(compiled));
  if (builds.length) return [[name, builds[0]]];
  if (included.has(file)) return [];
  if (process.env.HAYLEN_REQUIRE_PLAYGROUND_RUNTIME === '1')
    throw new Error(
      `The sample ${sample.path} has no compiled ${name}. Build the web demos before the examples with npm run demos:build.`,
    );
  if (!shaderProgram.test(readFileSync(path.join(engine, 'samples', sample.path, file), 'utf8')))
    warn(
      `The shader ${file} of ${sample.path} declares no program and no other shader includes it, so Haylen compiles nothing for it and the publication will stop at it.`,
    );
  return [];
}

// What a source needs before Haylen compiles it: a program of its own, or a library of Haylen that
// declares one. The check of the site has no compiled shaders, so this is all that it can prove
// there: a source without either never compiles. Whether the others compile, only the build of the
// demos tells.
const shaderProgram = /^[ \t]*(?:@program\b|@include[ \t]+haylen\/)/m;

// Shows a warning, which GitHub Actions lists on the page of the run.
function warn(message) {
  console.warn(process.env.GITHUB_ACTIONS === 'true' ? `::warning::${message}` : `Warning: ${message}`);
}

// The shader sources that other sources of the sample include. The Haylen tooling compiles no file
// of its own for a source that holds only shared blocks, so such a source needs none here.
function includedShaders(folder, sources) {
  const included = new Set();
  for (const file of sources) {
    const text = readFileSync(path.join(folder, file), 'utf8');
    for (const [, name] of text.matchAll(/^[ \t]*@include[ \t]+(\S+)/gm))
      for (const start of [path.posix.dirname(file), 'content/shaders'])
        included.add(path.posix.join(start, name));
  }
  return included;
}

// Whether a file of a plugin belongs to its web part: a file of the folder of its web module, or
// a script of the plugin folder that it adds to the page.
function webFiles(manifest) {
  const applies = (platforms) => !Array.isArray(platforms) || platforms.includes('web');
  const module = applies(manifest.parts?.web?.platforms) ? manifest.parts?.web?.module : undefined;
  const folder = module?.includes('/') ? module.slice(0, module.lastIndexOf('/') + 1) : null;
  const scripts = (manifest.contributions ?? [])
    .filter((item) => item.type === 'web.script' && item.file && applies(item.platforms))
    .map((item) => item.file);
  return (file) => file === module || (folder !== null && file.startsWith(folder)) || scripts.includes(file);
}

// Copies the package of every example from the samples of a Haylen checkout into
// `.cache/playground-examples/`, after checking that the Playground can hold it, with the guide
// that an AI reads before it writes an app.
export async function stageExamples(engine, target = examplesSource) {
  if (!existsSync(path.join(engine, '.git')) || !existsSync(path.join(engine, 'samples')))
    throw new Error(`Not a Git checkout of Haylen with its samples: ${engine}`);
  const samples = JSON.parse(await readFile(path.join(root, 'src/data/samples.json'), 'utf8'));
  const staging = target + '-staging';
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });

  const examples = [];
  for (const sample of exampleSamples(samples)) {
    const manifest = path.join(engine, 'samples', sample.path, 'haylen.json');
    if (!existsSync(manifest)) throw new Error(`The sample ${sample.path} is not in the Haylen checkout.`);
    const app = JSON.parse(await readFile(manifest, 'utf8'));
    if (app.kind === 'cpp')
      throw new Error(
        `${sample.path} is a C++ app, which the Playground cannot run. Give it a playgroundExclusion in src/data/samples.json.`,
      );
    const files = packageFiles(engine, sample, app);
    if (!files.some(([file]) => file === 'source/main.lua'))
      throw new Error(`The sample ${sample.path} has no source/main.lua.`);

    // The editor and the player refuse a project past these limits, so a sample that
    // outgrows them fails here and needs a playgroundExclusion with its reason.
    const entries = await Promise.all(files.map(async ([name, file]) => [name, await readFile(file)]));
    try {
      new Project(entries);
    } catch (error) {
      throw new Error(`The sample ${sample.path} does not fit in a Playground project. ${error.message}`);
    }
    for (const [name, file] of files) {
      const destination = path.join(staging, sample.path, name);
      await mkdir(path.dirname(destination), { recursive: true });
      await cp(file, destination, { dereference: false, errorOnExist: true, force: false });
    }
    examples.push(sample.path);
  }

  const guide = path.join(engine, 'docs/llms.txt');
  if (!existsSync(guide)) throw new Error('The Haylen checkout has no docs/llms.txt, the guide for an AI.');
  await cp(guide, path.join(staging, 'llms.txt'));

  const revision = git(engine, ['rev-parse', 'HEAD']).trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid engine revision');
  await writeFile(
    path.join(staging, 'manifest.json'),
    JSON.stringify({ schemaVersion: 1, engineRevision: revision, examples }, null, 2) + '\n',
  );
  await rm(target, { recursive: true, force: true });
  await rename(staging, target);
  return examples;
}

async function readStaged(samples) {
  const file = path.join(examplesSource, 'manifest.json');
  if (!existsSync(file))
    throw new Error(
      'The Playground examples were not staged. Run npm run playground:examples -- --engine-dir ../haylen.',
    );
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  const expected = exampleSamples(samples)
    .map((sample) => sample.path)
    .sort();
  if (
    manifest.schemaVersion !== 1 ||
    !/^[a-f0-9]{40}$/.test(manifest.engineRevision ?? '') ||
    !Array.isArray(manifest.examples) ||
    [...manifest.examples].sort().join('\n') !== expected.join('\n')
  )
    throw new Error(
      'The staged Playground examples do not match the sample catalogue. Run npm run playground:examples again.',
    );
  return manifest;
}

// Writes the catalogue of the editor, the ZIP of every example under `/examples/` and its
// QR code, all from the staged packages. The player and the examples must come from one
// Haylen revision, since each sample is written for the player of its revision.
export async function buildPlaygroundExamples(dist, origin, samples, pictures, playerRevision) {
  const staged = await readStaged(samples);
  if (playerRevision && playerRevision !== staged.engineRevision)
    throw new Error(
      'The Playground player and its examples come from different Haylen revisions. Stage both from the same checkout.',
    );
  await cp(path.join(examplesSource, 'llms.txt'), path.join(dist, 'llms.txt'));
  const codes = path.join(dist, 'playground/example-codes');
  const projects = [];
  for (const sample of exampleSamples(samples)) {
    const source = path.join(examplesSource, sample.path);
    const entries = [];
    for await (const file of filesUnder(source))
      entries.push([path.relative(source, file).split(path.sep).join('/'), await readFile(file)]);
    entries.sort(([a], [b]) => (a < b ? -1 : 1));
    const zip = await pack(new Project(entries));
    const archive = `/examples/${sample.path}.zip`;
    const qr = `example-codes/${sample.path}.svg`;
    const url = new URL(archive, origin).href;
    await mkdir(path.dirname(path.join(dist, archive)), { recursive: true });
    await mkdir(path.dirname(path.join(dist, 'playground', qr)), { recursive: true });
    await writeFile(path.join(dist, archive), zip);
    await writeFile(path.join(dist, 'playground', qr), encodeQR(url, 'svg', { border: 4 }) + '\n');
    projects.push({
      path: sample.path,
      name: sample.name,
      category: sample.category,
      description: sample.description,
      image: sample.image ? `/${samplePicture(pictures, sample)}` : '/favicon.svg',
      archive,
      qr: './' + qr,
      url,
    });
  }
  const catalog = { default: samples.find((sample) => sample.playgroundDefault).path, projects };
  await writeFile(path.join(dist, 'playground/examples.json'), JSON.stringify(catalog) + '\n');
  return catalog;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--engine-dir')
    throw new Error('Use --engine-dir <Haylen checkout with its samples>');
  const examples = await stageExamples(await realpath(args[1]));
  console.log(`Staged ${examples.length} Playground examples: ${examples.join(', ')}.`);
}
