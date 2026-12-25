import { pack } from './archive.mjs';
import { PlayerBridge } from './bridge.mjs';
import { PluginList } from './plugin-list.mjs';

const $ = (selector) => document.querySelector(selector);

// The preview of the project: Play, Pause and Stop, Auto update through the reload reports of
// the editor contract, and what the player reports. The engine decides which change restarts the
// app, so the editor only recreates the frame for a fresh Play and for a change of the web or
// engine parts of plugins, whose modules a page never unloads.
export class PreviewSession {
  static hotDelay = 700;
  static noContract = { console: false, inspection: false };
  static labels = {
    stopped: 'Stopped',
    loading: 'Starting…',
    running: 'Running',
    paused: 'Paused',
    error: 'Check your code',
    fatal: 'Restart needed',
    unresponsive: 'Not answering',
  };

  constructor({
    capabilities,
    workspace,
    consolePanel,
    inspector,
    debug,
    stats,
    editor,
    notify,
    onEscape,
    save,
  }) {
    this.capabilities = capabilities;
    this.workspace = workspace;
    this.console = consolePanel;
    this.inspector = inspector;
    this.debug = debug;
    this.stats = stats;
    this.editor = editor;
    this.notify = notify;
    this.onEscape = onEscape;
    this.save = save;
    this.bridge = new PlayerBridge((message) => this.receive(message));
    this.project = null;
    this.state = 'stopped';
    this.busy = false;
    this.generation = 0;
    this.runtimeFiles = new Map();
    this.pluginSignature = '';
    this.hotTimer = 0;
    this.applying = false;
    this.hotReload = $('#hot-reload');
    this.contract = PreviewSession.noContract;

    $('#play').addEventListener('click', () => this.play());
    $('#preview-play').addEventListener('click', () => this.play());
    $('#restart-preview').addEventListener('click', () => this.play(true));
    $('#pause').addEventListener('click', () => this.togglePause());
    $('#stop').addEventListener('click', () => this.stop());
    $('#end-project').addEventListener('click', () => this.terminate());
    this.hotReload.addEventListener('change', () => this.queueChanges());
  }

  use(project) {
    this.project = project;
  }

  setBusy(value) {
    this.busy = value;
    this.setState(this.state);
  }

  setState(state) {
    const changed = state !== this.state;
    this.state = state;
    const active = ['running', 'paused', 'error', 'unresponsive'].includes(state);
    $('#runtime-state').textContent = PreviewSession.labels[state];
    $('#play').disabled = state === 'loading' || this.busy;
    $('#pause').disabled = !['running', 'paused'].includes(state);
    $('#pause span').textContent = state === 'paused' ? 'Resume' : 'Pause';
    $('#stop').disabled = !active && state !== 'loading';
    $('#preview-alert').hidden = state !== 'unresponsive';
    const answering = active && state !== 'unresponsive';
    this.console.setAvailable(answering && this.contract.console);
    this.inspector.setRunning(answering && this.contract.inspection);
    if (changed && ['stopped', 'loading', 'fatal'].includes(state)) this.debug.detach();
  }

  // Whether the player runs a file as the editor shows it.
  runs(path) {
    return this.runtimeFiles.get(path) === this.project.files.get(path);
  }

  describePlugins() {
    return PluginList.describe(this.project.files, { engineParts: this.capabilities.has('engineParts') });
  }

  validate() {
    if (!this.project.files.has('haylen.json') || !this.project.files.has('source/main.lua'))
      throw new Error(
        'Check your project files: place haylen.json at the top level and main.lua inside the source folder.',
      );
    JSON.parse(this.project.text('haylen.json'));
  }

  // Ends the preview that runs, so its user data reaches its database, and reports a preview
  // that could not save it.
  async end() {
    clearTimeout(this.hotTimer);
    const problem = await this.bridge.stop();
    if (problem) this.console.log(`${problem} Data that the project had not saved yet is lost.`, 'warning');
  }

  async play(fresh = false) {
    if (this.state === 'loading' || this.busy) return;
    if (this.state === 'paused' && !fresh) {
      this.togglePause();
      return;
    }

    const generation = ++this.generation;
    const focus = !$('#code-editor').contains(document.activeElement);
    try {
      this.validate();
      this.setState('loading');
      await Promise.all([this.save(), this.end()]);
      if (generation !== this.generation) return;
      const plugins = this.describePlugins();
      for (const warning of plugins.warnings) this.console.log(warning, 'warning');
      this.contract = PreviewSession.noContract;
      this.runtimeFiles = new Map(this.project.files);
      this.pluginSignature = PreviewSession.signature(plugins);
      const bytes = await pack(this.project);
      if (generation !== this.generation) return;

      if (matchMedia('(max-width: 1100px)').matches && focus) this.workspace.show('preview');
      const hosting = this.capabilities.has('workerHosting') ? 'worker' : 'page';
      const frame = this.bridge.start({ bytes, hosting, plugins }, $('#preview-screen'));
      if (focus) frame.focus();
      $('#preview-cover').hidden = true;
      this.stats.reset('Starting…');
    } catch (error) {
      this.setState('fatal');
      this.console.log(error.message, 'error');
    }
  }

  // The plugins with a web or engine part and the paths of their files, which change when the list
  // that the player loaded no longer matches the project.
  static signature(plugins) {
    const files = [...plugins.files.keys()].sort();
    return JSON.stringify({ plugins: plugins.plugins, files });
  }

  async stop() {
    this.generation++;
    this.setState('stopped');
    await this.end();
    $('#preview-cover').hidden = false;
    this.stats.reset('Preview ready');
  }

  // Ends a project that holds the worker. The runtime tells that it stopped before it answers, and
  // that ends the preview, so an ended preview is the success of the request.
  async terminate() {
    this.generation++;
    try {
      await this.bridge.terminate();
    } catch (error) {
      if (error.code !== 'ended') this.console.log(error.message, 'error');
    }
    this.console.log(
      'The project was stopped because it did not answer. Fix the code that never ends, then press Play.',
      'warning',
    );
    this.setState('stopped');
    $('#preview-cover').hidden = false;
    this.stats.reset('Preview ready');
  }

  async togglePause() {
    const method = this.state === 'paused' ? 'resume' : 'pause';
    try {
      const { paused } = await this.bridge.request(method);
      this.setState(paused ? 'paused' : 'running');
      if (!paused) this.queueChanges();
    } catch (error) {
      if (error.code !== 'ended') this.console.log(error.message, 'error');
    }
  }

  queueChanges() {
    clearTimeout(this.hotTimer);
    if (!this.hotReload.checked || !this.bridge.running || !['running', 'error'].includes(this.state)) return;
    this.hotTimer = setTimeout(() => this.applyChanges(), PreviewSession.hotDelay);
  }

  async applyChanges() {
    if (this.applying) return;
    const files = [...this.project.files].filter(([path, bytes]) => this.runtimeFiles.get(path) !== bytes);
    const removed = [...this.runtimeFiles.keys()].filter((path) => !this.project.files.has(path));
    if (!files.length && !removed.length) return;

    let plugins;
    try {
      plugins = this.describePlugins();
    } catch (error) {
      this.console.log(error.message, 'error');
      return;
    }
    const changedPlugins =
      PreviewSession.signature(plugins) !== this.pluginSignature ||
      [...plugins.files.keys()].some((path) => this.runtimeFiles.get(path) !== this.project.files.get(path));
    if (changedPlugins) {
      this.console.log('Restarting the preview to load the plugins again.', 'info');
      this.play(true);
      return;
    }

    this.applying = true;
    this.runtimeFiles = new Map(this.project.files);
    try {
      // The log points of the edited files follow the lines of the text that the player runs next.
      await this.debug.follow([...files.map(([path]) => path), ...removed]);
      const { report, started } = await this.bridge.request('changes', { files, removed });
      if (started) this.showStart(started);
      else this.reloaded(report);
    } catch (error) {
      if (error.code !== 'ended') this.console.log(error.message, 'error');
    } finally {
      this.applying = false;
    }
    this.queueChanges();
  }

  // The reload report of the batch, or nothing when no file changed what the app runs since the
  // batch before it. A rejected file keeps the app running as before, so its error record reaches
  // the person only through the report.
  reloaded(report) {
    if (!report) return;
    if (report.restarted) {
      this.debug.clearError();
      this.console.log(`Restarting the project to apply your changes. ${report.reason}`, 'info');
      return;
    }

    this.editor.clearErrors();
    for (const { error } of report.rejected) {
      this.console.error(error);
      this.editor.markError(error.file, error.line, error.message);
    }
    const messages = {
      applied: ['Changes applied to the preview.', 'success'],
      unchanged: ['Saved. The project reads these files the next time it loads them.', 'info'],
      partial: ['Some changes applied. Fix the error to apply the rest.', 'warning'],
    };
    const message = messages[report.outcome];
    if (message) this.console.log(...message);
    if (report.resumed && this.state === 'error') this.setState('running');
  }

  receive({ type, detail }) {
    if (type === 'escape') this.onEscape();
    else if (type === 'hello') this.hello(detail);
    else if (type === 'started') {
      // The answer of the run tells of the first start with its error, and an app that a change
      // restarted and whose start failed shows its error screen, which its error record told.
      if (['loading', 'fatal', 'error'].includes(this.state)) return;
      this.setState('running');
      this.console.log(`Running ${detail.name || 'your project'}.`, 'success');
      this.queueChanges();
    } else if (type === 'stopped') {
      // The runtime that a fresh Play ends tells it stopped while the next one loads.
      if (this.state === 'loading') return;
      this.setState('stopped');
      this.bridge.close();
      $('#preview-cover').hidden = false;
      this.stats.reset('Preview ready');
    } else if (type === 'log') this.console.log(detail.line, detail.level);
    else if (type === 'stats') this.stats.show(detail);
    else if (type === 'logPoint') this.console.logPoint(detail);
    else if (type === 'error') this.showError(detail);
    else if (type === 'fatal') {
      this.setState('fatal');
      this.console.log(detail.message, 'error');
    } else if (type === 'unresponsive') this.setState('unresponsive');
    else if (type === 'responsive' && this.state === 'unresponsive') this.setState('running');
  }

  showError(error) {
    this.setState('error');
    this.console.error(error);
    this.editor.markError(error.file, error.line, error.message);
    this.debug.showError();
  }

  // The player is ready and has not run the project yet, so the debugger sees its first line.
  async hello({ capabilities, storage }) {
    const generation = this.generation;
    this.contract = { console: capabilities.console, inspection: capabilities.inspection };
    if (!storage.available) {
      this.console.log(storage.reason, 'warning');
      this.notify(storage.reason);
    }

    try {
      await this.debug.attach();
      const started = await this.bridge.request('run');
      if (generation === this.generation) this.showStart(started);
    } catch (error) {
      if (error.code === 'ended') return;
      this.setState('fatal');
      this.console.log(error.message, 'error');
    }
  }

  // The answer of a run: the app that started, with the error that stopped its start, if any.
  showStart({ app, error }) {
    if (error) this.showError(error);
    else {
      this.setState('running');
      this.console.log(`Running ${app.name || 'your project'}.`, 'success');
    }
    this.queueChanges();
  }
}
