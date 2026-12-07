import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { encodeQR } from 'qr';
import { pack } from '../src/playground/archive.mjs';
import { Project } from '../src/playground/project.mjs';
import { filesUnder } from './demo-artifacts.mjs';

export async function buildPlaygroundExamples(root, dist, origin) {
  const catalog = path.join(root, 'src/data/playground-examples.json');
  const examples = JSON.parse(await readFile(catalog, 'utf8'));
  const archives = path.join(dist, 'examples');
  const codes = path.join(dist, 'playground/example-codes');
  await Promise.all([mkdir(archives, { recursive: true }), mkdir(codes, { recursive: true })]);

  const ids = new Set();
  for (const example of examples.projects) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(example.id) || ids.has(example.id))
      throw new Error('Invalid or duplicate playground example ID.');
    if (!/^(?:starter|examples\/[a-z0-9-]+)$/.test(example.directory))
      throw new Error('Invalid playground example directory.');
    ids.add(example.id);

    const source = path.join(root, 'src/public/playground', example.directory);
    const files = [];
    for await (const file of filesUnder(source))
      files.push(path.relative(source, file).split(path.sep).join('/'));
    for (const required of ['haylen.json', 'source/main.lua', example.preview])
      if (!files.includes(required)) throw new Error(`Example ${example.id} is missing ${required}.`);

    example.files = files.sort();
    const entries = await Promise.all(
      example.files.map(async (file) => [file, await readFile(path.join(source, file))]),
    );
    const zip = await pack(new Project(entries));
    const archiveName = example.id + '.zip';
    const codeName = example.id + '.svg';
    example.archive = '/examples/' + archiveName;
    example.qr = './example-codes/' + codeName;
    example.url = new URL(example.archive, origin).href;
    const svg = encodeQR(example.url, 'svg', { border: 4 });
    await Promise.all([
      writeFile(path.join(archives, archiveName), zip),
      writeFile(path.join(codes, codeName), svg + '\n'),
    ]);
  }
  if (!ids.has(examples.default)) throw new Error('Missing default playground example.');
  await writeFile(path.join(dist, 'playground/examples.json'), JSON.stringify(examples) + '\n');
}
