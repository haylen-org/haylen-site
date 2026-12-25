import { Project, cleanPath } from './project.mjs';
import { pack } from './archive.mjs';
import { ActionDialog } from './action-dialog.mjs';
import { Capabilities } from './capabilities.mjs';
import { CodeEditor } from './code-editor.mjs';
import { ConsolePanel } from './console-panel.mjs';
import { DebuggerPanel } from './debugger-panel.mjs';
import { ExamplePicker } from './example-picker.mjs';
import { ExampleProjects } from './examples.mjs';
import { FileTree } from './file-tree.mjs';
import { InspectorPanel } from './inspector-panel.mjs';
import { LogPoints } from './log-points.mjs';
import { Notifications } from './notifications.mjs';
import { OfflineCache } from './offline-cache.mjs';
import { PreviewSession } from './preview-session.mjs';
import { PreviewViewport } from './preview-viewport.mjs';
import { ProjectImport } from './project-import.mjs';
import { ProjectLinkDialog } from './project-link-dialog.mjs';
import { StatsView } from './stats-view.mjs';
import { WorkspaceLayout } from './workspace-layout.mjs';
import { WorkspaceStore } from './workspace-store.mjs';
import './editor.css';

const $ = (selector) => document.querySelector(selector);

// The playground page: it opens the saved workspace, joins the parts of the IDE and owns the
// project that they all show, which every action replaces or changes as one step.
class Playground {
  static async start() {
    const capabilities = await Capabilities.detect({
      playerAvailable: $('.playground').dataset.runtime === 'available',
      enginePartsAvailable: $('.playground').dataset.engineParts === 'available',
    });
    capabilities.apply();
    await new Playground(capabilities).open();
  }

  constructor(capabilities) {
    this.capabilities = capabilities;
    this.project = new Project();
    this.busy = false;
    this.allowLeave = false;
    this.notices = new Notifications();
    this.notify = (text) => this.notices.show(text);
    this.examples = new ExampleProjects();
    this.dialog = new ActionDialog(this.notices);
    new PreviewViewport();

    this.workspace = new WorkspaceLayout(() => this.remember());
    this.store = new WorkspaceStore({ snapshot: () => this.snapshot(), notify: this.notify });
    this.tree = new FileTree({ onOpen: (path) => this.code.open(path), onRename: () => this.rename() });
    this.logPoints = new LogPoints((path) => this.logPointsChanged(path));
    this.debug = new DebuggerPanel({
      logPoints: this.logPoints,
      request: (method, params) => this.preview.bridge.request(method, params),
      reveal: (path, line) => this.code.reveal(path, line),
      isCurrent: (path) => this.preview.runs(path),
      onStates: () => this.code.showLogPoints(),
    });
    this.code = new CodeEditor({
      workspace: this.workspace,
      logPoints: this.logPoints,
      onCursor: (path, line) => this.debug.followCursor(path, line),
      onLogPoint: (path, line) => this.editLogPoint(path, line),
      onEdit: (path) => this.edited(path),
      onChange: () => this.showActive(),
      notify: this.notify,
    });
    this.console = new ConsolePanel({
      hasFile: (path) => this.project.files.has(path),
      reveal: (path, line) => this.code.reveal(path, line),
      run: (line) => this.preview.bridge.request('console', { line }),
    });
    this.inspector = new InspectorPanel({
      inspect: (path) => this.preview.bridge.request('inspect', { path }),
    });
    this.preview = new PreviewSession({
      capabilities,
      workspace: this.workspace,
      consolePanel: this.console,
      inspector: this.inspector,
      debug: this.debug,
      stats: new StatsView(),
      editor: this.code,
      notify: this.notify,
      onEscape: () => this.collapsePreview(),
      save: () => this.store.save(),
    });
    this.importer = new ProjectImport((items) => this.importFiles(items), this.notify);
    this.examplePicker = new ExamplePicker(
      this.examples,
      (example) => this.chooseExample(example),
      capabilities,
    );
    this.projectLink = new ProjectLinkDialog((next) => this.openLinkedProject(next));
    this.offline = new OfflineCache({ notify: this.notify, beforeUpdate: () => this.beforeUpdate() });
    this.listen();
    this.showBuildTime();
  }

  listen() {
    $('#new-file').addEventListener('click', () => this.addItem(false));
    $('#new-folder').addEventListener('click', () => this.addItem(true));
    $('#rename-item').addEventListener('click', () => this.rename());
    $('#delete-item').addEventListener('click', () => this.deleteItem());
    $('#back-home').addEventListener('click', (event) => this.leave(event));
    $('#expand-preview').addEventListener('click', () =>
      this.expandPreview(!$('.pg-output').classList.contains('is-expanded')),
    );
    $('#hot-reload').addEventListener('change', () => this.remember());
    $('#reset-button').addEventListener('click', () => {
      if (!this.busy) this.examplePicker.open();
    });
    $('#export-button').addEventListener('click', () => this.exportProject());
    $('#help-button').addEventListener('click', () => $('#help-dialog').showModal());
    $('#close-help').addEventListener('click', () => $('#help-dialog').close());
    $('#import-button').addEventListener('click', () => $('#import-dialog').showModal());
    $('#close-import').addEventListener('click', () => $('#import-dialog').close());
    $('#choose-files').addEventListener('click', () => {
      $('#import-dialog').close();
      $('#file-import').click();
    });
    $('#choose-folder').addEventListener('click', () => {
      $('#import-dialog').close();
      $('#folder-import').click();
    });
    $('#choose-url').addEventListener('click', () => this.projectLink.open(false));
    $('#choose-camera').addEventListener('click', () => this.projectLink.open(true));
    for (const tab of document.querySelectorAll('[data-panel-tab]'))
      tab.addEventListener('click', () => this.showPanel(tab.dataset.panelTab));
    document.addEventListener('keydown', (event) => this.shortcut(event));
    window.addEventListener('beforeunload', (event) => {
      if (this.allowLeave || this.store.isSaved()) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  snapshot() {
    return {
      files: [...this.project.files],
      folders: [...this.project.folders],
      active: this.code.active,
      hotReload: $('#hot-reload').checked,
      layout: { ...this.workspace.state },
      collapsed: [...this.tree.collapsed],
      logPoints: this.logPoints.snapshot(),
    };
  }

  remember() {
    this.store.remember(Boolean(this.code.active));
  }

  edited(path) {
    if (path === 'haylen.json') this.showProjectName();
    this.remember();
    this.preview.queueChanges();
  }

  // The project changed as a whole: files moved, left or arrived.
  changed() {
    this.code.forget();
    this.logPoints.prune(this.project.files);
    this.debug.showPoints();
    this.showProjectName();
    this.remember();
    this.preview.queueChanges();
  }

  logPointsChanged(path) {
    this.debug.changed(path);
    this.remember();
  }

  editLogPoint(path, line) {
    this.workspace.show('console');
    this.showPanel('debugger');
    this.debug.edit(path, line);
  }

  showActive() {
    this.tree.active = this.code.active;
    if (this.code.active) this.tree.selected = this.code.active;
    this.tree.render();
    this.remember();
  }

  use(project) {
    this.project = project;
    this.tree.use(project);
    this.code.use(project);
    this.preview.use(project);
  }

  showProjectName() {
    try {
      $('#project-name').textContent =
        JSON.parse(this.project.text('haylen.json')).name || 'Untitled project';
    } catch {
      $('#project-name').textContent = 'Your project';
    }
  }

  setBusy(value) {
    this.busy = value;
    for (const id of ['#import-button', '#export-button', '#reset-button']) $(id).disabled = value;
    this.preview.setBusy(value);
  }

  showPanel(name) {
    for (const tab of document.querySelectorAll('[data-panel-tab]')) {
      const selected = tab.dataset.panelTab === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      $(`#${tab.getAttribute('aria-controls')}`).hidden = !selected;
    }
    $('#clear-console').hidden = name !== 'console';
    if (name === 'inspector') this.inspector.refresh();
  }

  shortcut(event) {
    if (event.key === 'Escape') {
      this.collapsePreview();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || $('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key === 'b') {
      event.preventDefault();
      this.workspace.toggle('files');
    }
    if (key === 'w' && this.code.active) {
      event.preventDefault();
      this.code.close();
    }
  }

  collapsePreview() {
    if ($('.pg-output').classList.contains('is-expanded') && !$('dialog[open]')) this.expandPreview(false);
  }

  expandPreview(expanded) {
    const panel = $('.pg-output');
    panel.classList.toggle('is-expanded', expanded);
    panel.setAttribute('role', expanded ? 'dialog' : 'region');
    if (expanded) panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');

    const button = $('#expand-preview');
    button.setAttribute('aria-label', expanded ? 'Restore editor layout' : 'Expand preview');
    button.title = button.getAttribute('aria-label');
    button.setAttribute('aria-pressed', String(expanded));
    for (const selector of ['.pg-heading', '.pg-toolbar', '.pg-activity', '.pg-files', '.pg-code'])
      $(selector).inert = expanded;
    this.workspace.render();
    button.focus();
  }

  async addItem(folder) {
    const base = this.tree.selectedFolder();
    const name = await this.dialog.ask(
      folder ? 'New folder' : 'New file',
      'Enter a name. To put it in a folder, use a name such as source/player.lua.',
      (base ? base + '/' : '') + (folder ? 'new-folder' : 'untitled.lua'),
      'Save',
      (value) => this.project.fork().add(value, folder),
    );
    if (!name) return;
    try {
      const path = cleanPath(name);
      this.project.add(path, folder);
      this.tree.selected = path;
      if (folder) this.tree.render();
      else this.code.open(path);
      this.changed();
    } catch (error) {
      this.notify(error.message);
    }
  }

  async rename() {
    const from = this.tree.selected;
    if (!this.project.has(from)) return;
    const requested = await this.dialog.ask(
      'Rename or move',
      'Change the name or folder. If your code uses the old name, update it there too.',
      from,
      'Save',
      (value) => {
        if (value !== from) this.project.fork().move(from, value);
      },
    );
    if (!requested || requested === from) return;
    try {
      const to = cleanPath(requested);
      const active = this.code.active;
      this.project.move(from, to);
      this.logPoints.rename(from, to);
      this.code.forget();
      this.tree.selected = to;
      const next = active === from || active.startsWith(from + '/') ? to + active.slice(from.length) : active;
      if (this.project.files.has(next)) this.code.open(next, false);
      else this.code.close();
      this.changed();
    } catch (error) {
      this.notify(error.message);
    }
  }

  async deleteItem() {
    const path = this.tree.selected;
    if (!this.project.has(path)) return;
    const inside = this.project.folders.has(path) ? ' and everything inside it' : '';
    const confirmed = await this.dialog.ask(
      'Delete this item?',
      `${path}${inside} will be removed. Export a ZIP first if you need a backup.`,
      null,
      'Delete',
    );
    if (!confirmed) return;
    this.project.remove(path);
    this.code.forget();
    this.tree.selected = '';
    if (this.project.files.has(this.code.active)) this.code.open(this.code.active, false);
    else this.code.close();
    this.changed();
  }

  async leave(event) {
    event.preventDefault();
    await this.store.save();
    const description = this.store.isSaved()
      ? 'Your project is saved in this browser. Leave the editor and return to the Haylen home page?'
      : 'The latest changes could not be saved. Export a ZIP to keep your work before leaving.';
    if (!(await this.dialog.ask('Leave the playground?', description, null, 'Back to Home'))) return;
    await this.preview.end();
    this.allowLeave = true;
    location.assign($('#back-home').href);
  }

  // Replaces the whole project, ending the preview of the project it replaces first.
  async replaceProject(next, path = 'source/main.lua') {
    await this.preview.stop();
    this.use(next);
    this.logPoints.restore([]);
    this.debug.showPoints();
    this.tree.selected = '';
    this.tree.collapsed.clear();
    for (const folder of next.folders) if (folder.includes('/')) this.tree.collapsed.add(folder);
    this.code.forget();
    this.code.close();
    this.showProjectName();
    this.code.open(next.files.has(path) ? path : next.files.keys().next().value, false);
    this.remember();
  }

  async chooseExample(example) {
    const confirmed = await this.dialog.ask(
      `Load ${example.name}?`,
      'This replaces all your current files. Use Export ZIP first to keep a copy.',
      null,
      'Load example',
    );
    if (!confirmed) return;
    this.setBusy(true);
    try {
      await this.replaceProject(await this.examples.load(example.path));
      await this.store.save();
      this.notify(`${example.name} loaded.`);
    } catch (error) {
      this.notify(error.message);
    } finally {
      this.setBusy(false);
    }
  }

  async exportProject() {
    if (this.busy) return;
    this.setBusy(true);
    try {
      await this.store.save();
      const bytes = await pack(this.project);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const anchor = document.createElement('a');
      const name = $('#project-name')
        .textContent.toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');
      anchor.href = url;
      anchor.download = (name || 'haylen-project') + '.zip';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.notify('Project downloaded. Keep the ZIP as a backup.');
    } catch (error) {
      this.notify(error.message);
    } finally {
      this.setBusy(false);
    }
  }

  async openZipProject(next) {
    const confirmed = await this.dialog.ask(
      'Open this project?',
      'This ZIP will replace the current project. Export a backup first if you want to keep your work.',
      null,
      'Open project',
    );
    if (!confirmed) return;
    await this.replaceProject(next);
    await this.store.save();
    this.console.log('Project opened.', 'success');
  }

  async openLinkedProject(next) {
    $('#import-dialog').close();
    this.setBusy(true);
    try {
      await this.openZipProject(next);
    } catch (error) {
      this.notify(error.message);
      this.console.log(error.message, 'error');
    } finally {
      this.setBusy(false);
    }
  }

  async importFiles(items) {
    if (this.busy || !items.length) return;
    this.setBusy(true);
    try {
      if (ProjectImport.isZip(items)) {
        await this.openZipProject(await ProjectImport.readZip(items[0]));
        return;
      }

      const base = this.tree.selectedFolder();
      const { next, entries, replaced } = await ProjectImport.read(items, this.project, base);
      const where = base || 'the main folder';
      if (replaced.length) {
        const confirmed = await this.dialog.ask(
          'Replace existing files?',
          `${replaced.length} files already exist in ${where}. Their contents will be replaced.`,
          null,
          'Replace files',
        );
        if (!confirmed) return;
      }

      const active = this.code.active;
      this.use(next);
      this.code.forget();
      if (entries.length) this.code.open(entries[0][0]);
      else if (next.files.has(active)) this.code.open(active, false);
      else this.code.close();
      this.changed();
      this.console.log(`Imported ${entries.length} files into ${where}.`, 'success');
      this.notify('Files added to your project.');
    } catch (error) {
      this.notify(error.message);
      this.console.log(error.message, 'error');
    } finally {
      this.setBusy(false);
    }
  }

  async beforeUpdate() {
    await this.store.save();
    if (!this.store.db || !this.store.isSaved()) return false;
    await this.preview.end();
    this.allowLeave = true;
    return true;
  }

  showBuildTime() {
    const time = $('#build-time');
    time.title = `Built ${new Date(time.dateTime).toUTCString()}. The date below uses your local time.`;
    time.textContent = new Date(time.dateTime).toLocaleString(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }

  async open() {
    this.preview.setState('stopped');
    try {
      let saved;
      try {
        saved = await this.store.open();
      } catch {
        this.notify('Your browser could not save this project. Use Export ZIP to keep a copy.');
      }
      if (saved) this.restore(saved);
      else {
        await this.replaceProject(await this.examples.load());
        await this.store.save();
      }
    } catch (error) {
      this.notify(error.message);
      this.console.log(error.message, 'error');
      $('#save-status').textContent = 'Could not open project';
    }

    if (this.capabilities.has('player')) this.offline.start();
    else {
      $('#offline-status').textContent = 'Preview unavailable';
      this.notify(this.capabilities.reason('player'));
    }
  }

  restore(saved) {
    this.use(new Project(saved.files, saved.folders));
    this.logPoints.restore(saved.logPoints);
    this.logPoints.prune(this.project.files);
    this.debug.showPoints();
    $('#hot-reload').checked = saved.hotReload !== false;
    this.workspace.restore(saved.layout);
    for (const folder of saved.collapsed || []) this.tree.collapsed.add(folder);
    this.showProjectName();
    const path =
      saved.active === ''
        ? null
        : this.project.files.has(saved.active)
          ? saved.active
          : this.project.files.keys().next().value;
    if (path) this.code.open(path, false);
    else this.code.close();
    $('#save-status').textContent = 'Saved project opened';
  }
}

Playground.start();
