import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

// Joins the samples that several machines compiled, one folder with a manifest each, into one folder.
// Parts of different engine commits or configurations never mix, and no sample comes twice.
export async function joinDemos(folders, output) {
  if (!folders.length) throw new Error('No parts of compiled samples to join');
  const staging = `${output}-staging`;
  await rm(staging, { force: true, recursive: true });
  await mkdir(staging, { recursive: true });
  let joined = null;
  for (const folder of folders) {
    const manifest = JSON.parse(await readFile(path.join(folder, 'manifest.json'), 'utf8'));
    const { samples, ...build } = manifest;
    joined ??= { ...build, samples: {} };
    for (const [key, value] of Object.entries(build))
      if (joined[key] !== value) throw new Error(`The part ${folder} has another ${key}: ${value}`);
    for (const [slug, entry] of Object.entries(samples)) {
      if (joined.samples[slug]) throw new Error(`Two parts hold the sample ${slug}`);
      joined.samples[slug] = entry;
    }
    for (const entry of await readdir(folder))
      if (entry !== 'manifest.json')
        await cp(path.join(folder, entry), path.join(staging, entry), { recursive: true });
  }
  await writeFile(path.join(staging, 'manifest.json'), JSON.stringify(joined, null, 2) + '\n');
  await rm(output, { force: true, recursive: true });
  await rename(staging, output);
  return joined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  joinDemos(process.argv.slice(2), path.join(root, '.cache/web-demos'))
    .then((manifest) => console.log(`Joined ${Object.keys(manifest.samples).length} samples`))
    .catch((error) => {
      console.error(`Web demos: ${error.message}`);
      process.exitCode = 1;
    });
}
