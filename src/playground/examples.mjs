import { unpack } from './archive.mjs';

// Every example is the ZIP of a Haylen sample. Loading one never merges its files.
export class ExampleProjects {
  async catalog() {
    if (!this.manifest) {
      const response = await fetch('./examples.json');
      if (!response.ok) throw new Error('The examples could not load. Check your connection and try again.');
      this.manifest = await response.json();
    }
    return this.manifest;
  }

  async load(path) {
    const catalog = await this.catalog();
    const example = catalog.projects.find((project) => project.path === (path ?? catalog.default));
    if (!example)
      throw new Error('This example could not be found. Reload the page and choose an example again.');
    const response = await fetch(example.archive);
    if (!response.ok) throw new Error(`Could not load ${example.name}. Check your connection and try again.`);
    return unpack(new Uint8Array(await response.arrayBuffer()));
  }
}
