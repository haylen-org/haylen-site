import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unpack } from '../src/playground/archive.mjs';
import { examplesSource } from './playground-examples.mjs';

// Puts the compiled samples, the player and the examples of an earlier `dist/` back where the
// build takes them from, so a change of the site alone publishes without compiling the engine.
export async function restoreSite(published) {
  const cache = fileURLToPath(new URL('../.cache/', import.meta.url));
  for (const [source, name] of [
    ['web-demos', 'web-demos'],
    ['playground/runtime', 'web-player'],
  ]) {
    await rm(path.join(cache, name), { recursive: true, force: true });
    await cp(path.join(published, source), path.join(cache, name), { recursive: true });
  }

  // A sample that left the catalogue since then stays out.
  const catalogue = JSON.parse(await readFile(new URL('../src/data/samples.json', import.meta.url), 'utf8'));
  const listed = new Set(catalogue.map((sample) => sample.path));
  const demos = path.join(cache, 'web-demos');
  const manifest = JSON.parse(await readFile(path.join(demos, 'manifest.json'), 'utf8'));
  for (const sample of Object.keys(manifest.samples)) {
    if (listed.has(sample)) continue;
    delete manifest.samples[sample];
    await rm(path.join(demos, sample), { recursive: true, force: true });
  }
  await writeFile(path.join(demos, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  await rm(examplesSource, { recursive: true, force: true });
  const archives = path.join(published, 'examples');
  const examples = [];
  for (const file of await readdir(archives, { recursive: true })) {
    if (!file.endsWith('.zip')) continue;
    const example = file.slice(0, -'.zip'.length).split(path.sep).join('/');
    const project = await unpack(await readFile(path.join(archives, file)));
    for (const [name, bytes] of project.files) {
      const destination = path.join(examplesSource, example, name);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, bytes);
    }
    examples.push(example);
  }
  await cp(path.join(published, 'llms.txt'), path.join(examplesSource, 'llms.txt'));
  const { engineRevision } = JSON.parse(await readFile(path.join(cache, 'web-player/manifest.json'), 'utf8'));
  await writeFile(
    path.join(examplesSource, 'manifest.json'),
    JSON.stringify({ schemaVersion: 1, engineRevision, examples }, null, 2) + '\n',
  );
  return examples;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Use restore-site.mjs <folder of a published site>');
  const examples = await restoreSite(path.resolve(process.argv[2]));
  console.log(`Restored the compiled samples, the player and ${examples.length} examples.`);
}
