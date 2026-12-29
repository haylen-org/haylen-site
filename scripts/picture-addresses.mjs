import { createHash } from 'node:crypto';
import { readFile, readdir, rename } from 'node:fs/promises';
import path from 'node:path';

const samplePictures = 'assets/samples';

// Renames the previews of the samples and the social cover of the output after their content, so a browser that
// keeps a picture never shows it once the picture changed. Returns the new address of each one by its old one.
export async function addressPictures(dist, socialImage) {
  const pictures = (await readdir(path.join(dist, samplePictures))).map(
    (name) => `${samplePictures}/${name}`,
  );
  const addresses = new Map();
  for (const picture of [...pictures, socialImage]) {
    const hash = createHash('sha256').update(await readFile(path.join(dist, picture)));
    const { dir, name, ext } = path.posix.parse(picture);
    const address = `${dir}/${name}.${hash.digest('hex').slice(0, 12)}${ext}`;
    await rename(path.join(dist, picture), path.join(dist, address));
    addresses.set(picture, address);
  }
  return addresses;
}

// Names the picture of a sample by its address in the output.
export function samplePicture(addresses, sample) {
  return addresses.get(`${samplePictures}/${sample.image}`);
}
