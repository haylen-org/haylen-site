import { openDatabase, storage } from './project.mjs';

// Saves the workspace in IndexedDB shortly after each change, and at once when the page hides.
// Every save waits for the one before it, and the status tells whether the latest change is safe.
export class WorkspaceStore {
  static delay = 650;

  constructor({ snapshot, notify }) {
    this.snapshot = snapshot;
    this.notify = notify;
    this.db = null;
    this.revision = 0;
    this.savedRevision = 0;
    this.saving = Promise.resolve();
    this.timer = 0;
    this.status = document.querySelector('#save-status');
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !this.isSaved()) this.save();
    });
  }

  // Answers the saved workspace, or nothing for a browser without one.
  async open() {
    this.db = await openDatabase();
    return storage(this.db, 'load');
  }

  isSaved() {
    return this.savedRevision === this.revision;
  }

  remember(dirty) {
    this.revision++;
    clearTimeout(this.timer);
    this.status.textContent = 'Saving…';
    document.querySelector('#dirty-mark').hidden = !dirty;
    this.timer = setTimeout(() => this.save(), WorkspaceStore.delay);
  }

  save() {
    clearTimeout(this.timer);
    const revision = this.revision;
    const snapshot = this.snapshot();
    // Each save reports its own failure, so the chain always continues.
    this.saving = this.saving
      .then(async () => {
        if (!this.db)
          throw new Error('Your browser could not save this project. Use Export ZIP to keep a copy.');
        await storage(this.db, 'save', snapshot);
        this.savedRevision = revision;
        if (revision === this.revision) {
          this.status.textContent = 'Saved on this device';
          document.querySelector('#dirty-mark').hidden = true;
        }
      })
      .catch((error) => {
        this.status.textContent = 'Could not save — export ZIP';
        this.notify(error.message);
      });
    return this.saving;
  }
}
