// The disposable frame that hosts the Haylen player of one preview. Project data stays in the
// editor, which boots the frame with the packed project, the hosting mode and the web parts of
// its plugins, and then talks to it through a private port. The frame is a classic script, so
// the import map of the plugins comes before any module of the page loads.
class PreviewHost {
  // The version of the editor contract that this playground speaks.
  static protocol = 2;
  // The same limits as the editor, so the player refuses nothing the editor accepts.
  static projectBudget = { files: 1000, bytes: 64 * 1024 * 1024 };
  // How long the worker may go without answering before the editor hears that the project holds it.
  static heartbeatLimit = 2000;
  static heartbeatInterval = 500;
  static pluginFiles = 'plugin-files';

  constructor() {
    this.token = location.hash.slice(1);
    this.port = null;
    this.pluginFiles = new Map();
    // Batches of changes apply one at a time, so an edit never interleaves with the reload of
    // the batch before it. A paused app answers them only once it resumes, so the other
    // requests never wait behind a batch.
    this.changes = Promise.resolve();
    this.unresponsive = false;
  }

  listen() {
    window.addEventListener('message', (event) => this.connect(event));
    window.addEventListener('error', (event) => this.pageError(event));
    window.addEventListener('unhandledrejection', (event) =>
      this.send('fatal', { message: String(event.reason?.message ?? event.reason) }),
    );
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.send('escape');
    });
    if ('serviceWorker' in navigator)
      navigator.serviceWorker.onmessage = (event) => this.servePluginFile(event);
    parent.postMessage({ haylenPlayground: this.token, type: 'ready' }, location.origin);
  }

  send(type, detail = {}) {
    this.port?.postMessage({ type, detail });
  }

  editor() {
    return window.Module?.haylen?.editor;
  }

  request(method, params) {
    return this.editor().request(method, params);
  }

  connect({ source, origin, data, ports }) {
    if (
      this.port ||
      source !== parent ||
      origin !== location.origin ||
      data?.haylenPlayground !== this.token ||
      data.type !== 'boot' ||
      !ports[0]
    )
      return;
    this.port = ports[0];
    this.port.onmessage = ({ data: message }) => this.command(message);
    this.start(data.detail).catch((error) => this.send('fatal', { message: error.message }));
  }

  command({ id, method, params }) {
    const answer = (work) =>
      Promise.resolve()
        .then(work)
        .then(
          (result) => this.port?.postMessage({ type: 'answer', id, ok: true, result }),
          (error) =>
            this.port?.postMessage({
              type: 'answer',
              id,
              ok: false,
              error: { code: error.code ?? 'failed', message: error.message },
            }),
        );

    if (method === 'changes') {
      this.changes = this.changes.then(() => answer(() => this.applyChanges(params)));
      return;
    }
    if (method === 'dispose') answer(() => this.dispose());
    else if (method === 'terminate') answer(() => this.editor().terminate());
    else if (['pause', 'resume', 'console', 'inspect'].includes(method))
      answer(() => this.request(method, params));
    else answer(() => Promise.reject(new Error(`The preview has no request "${method}".`)));
  }

  async applyChanges({ files, removed }) {
    const operations = [
      ...removed.map((path) => ({ op: 'remove', path })),
      ...files.map(([path, content]) => ({ op: 'write', path, content })),
    ];
    await this.request('edit', { operations });
    const { report } = await this.request('applyChanges');
    return report;
  }

  // A runtime that has not loaded yet holds nothing to end.
  async dispose() {
    clearInterval(this.heartbeatTimer);
    if (!this.editor()) return { disposed: true };
    return this.request('dispose');
  }

  async start({ bytes, hosting, plugins }) {
    const response = await fetch('./runtime/haylen.wasm.gz');
    if (!response.ok || !response.body)
      throw new Error(`The preview runtime could not be downloaded (HTTP ${response.status}).`);
    const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
    const wasmBinary = new Uint8Array(await new Response(decoded).arrayBuffer());
    const worker = hosting === 'worker';
    const runtimeUrl = new URL('./runtime/haylen.js', location.href).href;
    const pluginList = plugins.plugins.length ? await this.preparePlugins(plugins) : null;

    window.Module = {
      canvas: document.querySelector('canvas'),
      wasmBinary,
      locateFile: (file) => new URL(`./runtime/${file}`, location.href).href,
      onAbort: (message) => this.send('fatal', { message: String(message) }),
      haylen: {
        ...(worker ? { hosting: 'worker', runtimeUrl } : {}),
        development: true,
        packageData: bytes,
        projectBudget: PreviewHost.projectBudget,
        // Playground saves stay apart from the gallery samples served by the same origin.
        storageNamespace: 'playground',
        ...(pluginList ? { pluginList } : {}),
        onLog: (level, line) => this.send('log', { level, line }),
        onStarted: (app) => {
          document.querySelector('#loading').hidden = true;
          this.send('started', app);
        },
        onStopped: (stopped) => this.send('stopped', stopped ?? {}),
        onError: (error) => {
          document.querySelector('#loading').hidden = true;
          this.send('error', error);
        },
        onStats: (stats) => this.send('stats', stats),
      },
    };

    const script = document.createElement('script');
    script.src = worker ? './runtime/haylen-page.js' : runtimeUrl;
    script.onload = () =>
      this.checkContract(worker).catch((error) => this.send('fatal', { message: error.message }));
    script.onerror = () =>
      this.send('fatal', {
        message: 'The preview could not load. Connect to the internet and reload this tab, then press Play.',
      });
    document.head.append(script);
  }

  async checkContract(worker) {
    const { protocol, capabilities, storage } = await this.request('hello');
    if (protocol !== PreviewHost.protocol)
      throw new Error(
        `This preview player speaks version ${protocol} of the editor contract, and the playground needs version ${PreviewHost.protocol}. Reload the page to get the current playground.`,
      );
    if (!capabilities.packageEditing || !capabilities.developmentReload)
      throw new Error(
        'This preview player cannot edit the project while it runs. Reload the page to get the current playground.',
      );
    this.send('hello', { capabilities, storage });
    if (worker) this.heartbeatTimer = setInterval(() => this.watchHeartbeat(), PreviewHost.heartbeatInterval);
  }

  // The worker answers four times a second while the project lets it, so a long silence means
  // that code of the project holds it.
  watchHeartbeat() {
    const milliseconds = this.editor().heartbeat();
    const unresponsive = milliseconds > PreviewHost.heartbeatLimit;
    if (unresponsive === this.unresponsive) return;
    this.unresponsive = unresponsive;
    this.send(unresponsive ? 'unresponsive' : 'responsive', { milliseconds });
  }

  // The service worker of the playground serves the files of the web parts of the plugins at
  // addresses of their own, so a module imports the files of its folder by relative paths. The
  // import map lets a module import the module of another plugin as `haylen-plugin:<id>`.
  async preparePlugins({ plugins, files }) {
    if (!navigator.serviceWorker?.controller)
      throw new Error(
        'Plugins with a web part load through the offline files of the playground, which this tab has not installed. Reload the page, then press Play.',
      );
    this.pluginFiles = files;
    const address = (path) =>
      new URL(`./${PreviewHost.pluginFiles}/${this.token}/${path}`, location.href).href;
    const script = async ({ file, src, integrity }) =>
      file
        ? { src: address(file), integrity: await PreviewHost.integrity(files.get(file)) }
        : { src, integrity };

    const imports = Object.fromEntries(
      plugins.map((plugin) => [`haylen-plugin:${plugin.id}`, address(plugin.module)]),
    );
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({ imports });
    document.head.append(map);

    const entries = await Promise.all(
      plugins.map(async (plugin) => ({
        ...plugin,
        module: address(plugin.module),
        scripts: await Promise.all(plugin.scripts.map(script)),
      })),
    );
    return URL.createObjectURL(
      new Blob([JSON.stringify({ plugins: entries })], { type: 'application/json' }),
    );
  }

  static async integrity(bytes) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-384', bytes));
    return `sha384-${btoa(String.fromCharCode(...digest))}`;
  }

  servePluginFile(event) {
    const { data, ports } = event;
    if (data?.type !== 'haylen-plugin-file' || !ports[0]) return;
    const prefix = `${this.token}/`;
    const bytes = data.path.startsWith(prefix)
      ? this.pluginFiles.get(data.path.slice(prefix.length))
      : undefined;
    ports[0].postMessage(bytes ? { bytes } : { missing: true });
  }

  pageError(event) {
    // Browser resize delivery can defer a notification without stopping the app.
    if (
      !event.error &&
      [
        'ResizeObserver loop completed with undelivered notifications.',
        'ResizeObserver loop limit exceeded',
      ].includes(event.message)
    )
      return;
    this.send('fatal', { message: event.message });
  }
}

new PreviewHost().listen();
