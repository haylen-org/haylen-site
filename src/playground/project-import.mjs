import { cleanPath, limits } from './project.mjs';
import { unpack } from './archive.mjs';

// Reads what the person brings into the project: files and folders that the file pickers choose
// or that land on the file list, or one ZIP that replaces the project.
export class ProjectImport {
  static tooMany = 'Choose up to 1,000 files and folders at a time.';

  constructor(onItems, notify) {
    this.onItems = onItems;
    this.notify = notify;
    this.pane = document.querySelector('.pg-files');
    this.dragDepth = 0;

    for (const id of ['#file-import', '#folder-import'])
      document.querySelector(id).addEventListener('change', async (event) => {
        const files = [...event.target.files];
        await this.onItems(files.map((file) => ({ path: file.webkitRelativePath || file.name, file })));
        event.target.value = '';
      });
    this.pane.addEventListener('dragenter', (event) => this.dragEnter(event));
    this.pane.addEventListener('dragover', (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });
    this.pane.addEventListener('dragleave', () => {
      if (--this.dragDepth <= 0) this.pane.classList.remove('is-dragging');
    });
    this.pane.addEventListener('drop', (event) => this.drop(event));
    // A file dropped anywhere else never replaces the page.
    window.addEventListener('dragover', (event) => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    });
    window.addEventListener('drop', (event) => event.preventDefault());
  }

  dragEnter(event) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    this.dragDepth++;
    this.pane.classList.add('is-dragging');
  }

  async drop(event) {
    event.preventDefault();
    this.dragDepth = 0;
    this.pane.classList.remove('is-dragging');
    // The browser owns the entry handles only until the drop event ends.
    const entries = [...event.dataTransfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
    const files = [...event.dataTransfer.files].map((file) => ({ path: file.name, file }));
    try {
      const items = [];
      for (const entry of entries) items.push(...(await ProjectImport.readEntry(entry)));
      await this.onItems(entries.length ? items : files);
    } catch (error) {
      this.notify(error.message);
    }
  }

  static async readEntry(entry, prefix = '') {
    cleanPath(prefix + entry.name);
    if (entry.isFile)
      return [
        {
          path: prefix + entry.name,
          file: await new Promise((resolve, reject) => entry.file(resolve, reject)),
        },
      ];

    const reader = entry.createReader();
    const children = [];
    let batch;
    do {
      batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      children.push(...batch);
      if (children.length > limits.files) throw new Error(ProjectImport.tooMany);
    } while (batch.length);

    const result = [{ path: prefix + entry.name, folder: true }];
    for (const child of children) {
      result.push(...(await ProjectImport.readEntry(child, prefix + entry.name + '/')));
      if (result.length > limits.files) throw new Error(ProjectImport.tooMany);
    }
    return result;
  }

  static isZip(items) {
    return items.length === 1 && !items[0].folder && /\.zip$/i.test(items[0].path);
  }

  static async readZip({ file }) {
    if (file.size > limits.bytes) throw new Error('This ZIP is too large. Choose one smaller than 64 MB.');
    return unpack(new Uint8Array(await file.arrayBuffer()));
  }

  // The project with the items added under `base`, the files it added and the files it replaced,
  // checked against the limits before any file is read.
  static async read(items, project, base) {
    const prefix = base ? base + '/' : '';
    if (items.length > limits.files) throw new Error(ProjectImport.tooMany);
    let total = 0;
    for (const { path, file, folder } of items) {
      cleanPath(prefix + path);
      if (folder) continue;
      total += file.size;
      if (file.size > limits.fileBytes || total > limits.bytes)
        throw new Error(
          `Could not add ${path}. Each file can be up to 16 MB, and the whole project up to 64 MB.`,
        );
    }

    const entries = await Promise.all(
      items
        .filter((item) => !item.folder)
        .map(async ({ path, file }) => [cleanPath(prefix + path), new Uint8Array(await file.arrayBuffer())]),
    );
    const folders = items.filter((item) => item.folder).map(({ path }) => cleanPath(prefix + path));
    const next = project.fork();
    next.import(entries, folders);
    const replaced = entries.filter(([path]) => project.files.has(path));
    return { next, entries, replaced };
  }
}
