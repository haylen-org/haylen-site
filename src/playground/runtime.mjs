// The disposable frame that hosts the Haylen player of one preview. Project data stays in the
// editor, which boots the frame with the packed project, the hosting mode and the plugins of the
// project, and then talks to it through a private port. The page starts with an empty package, so
// the plugins and the log points are there before the first run. The frame is a classic script,
// so the import map of the plugins comes before any module of the page loads.
class PreviewHost {
  // The version of the editor contract that this playground speaks.
  static protocol = 6;
  // The same limits as the editor, so the player refuses nothing the editor accepts.
  static projectBudget = { files: 1000, bytes: 64 * 1024 * 1024 };
  // How long the worker may go without answering before the editor hears that the project holds it.
  static heartbeatLimit = 2000;
  static heartbeatInterval = 500;
  static pluginFiles = 'plugin-files';
  // The requests of the editor contract that the editor sends as they are.
  static requests = [
    'pause',
    'resume',
    'console',
    'inspect',
    'setLogPoints',
    'watchErrors',
    'errorStack',
    'scopes',
    'variables',
    'evaluate',
  ];

  constructor() {
    this.token = location.hash.slice(1);
    this.port = null;
    this.pluginFiles = new Map();
    // Batches of changes apply one at a time, so an edit never interleaves with the reload of
    // the batch before it. A paused app answers them only once it resumes, so the other
    // requests never wait behind a batch.
    this.changes = Promise.resolve();
    this.unresponsive = false;
    this.ran = false;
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
    if (method === 'run') answer(() => this.run());
    else if (method === 'dispose') answer(() => this.dispose());
    else if (method === 'terminate') answer(() => this.editor().terminate());
    else if (PreviewHost.requests.includes(method)) answer(() => this.request(method, params));
    else answer(() => Promise.reject(new Error(`The preview has no request "${method}".`)));
  }

  // Runs the project of the preview with its plugins. The answer carries the error that stopped
  // the start, which the player tells nowhere else.
  async run() {
    this.ran = true;
    if (this.plugins.plugins.length) await this.loadPlugins(this.plugins);
    const started = await this.request('loadZip', { bytes: this.bytes });
    this.bytes = null;
    return this.started(started);
  }

  started({ app, error }) {
    document.querySelector('#loading').hidden = true;
    return { app, error };
  }

  // Answers the reload report of the batch, or how the project started when none was running, such
  // as after a start that a damaged `haylen.json` stopped.
  async applyChanges({ files, removed }) {
    const operations = [
      ...removed.map((path) => ({ op: 'remove', path })),
      ...files.map(([path, content]) => ({ op: 'write', path, content })),
    ];
    await this.request('edit', { operations });
    try {
      const { report } = await this.request('applyChanges');
      return { report };
    } catch (error) {
      if (error.code !== 'notRunning') throw error;
      return { started: this.started(await this.request('run')) };
    }
  }

  // A runtime that has not loaded yet holds nothing to end.
  async dispose() {
    clearInterval(this.heartbeatTimer);
    if (!this.editor()) return { disposed: true };
    return this.request('dispose');
  }

  // Plugins with an engine part need the player that loads side modules.
  async start({ bytes, hosting, plugins }) {
    this.bytes = bytes;
    this.plugins = plugins;
    const engineParts = plugins.plugins.some((plugin) => plugin.engineModule);
    const folder = engineParts ? './dynamic-runtime/' : './runtime/';
    const response = await fetch(`${folder}haylen.wasm.gz`);
    if (!response.ok || !response.body)
      throw new Error(`The preview runtime could not be downloaded (HTTP ${response.status}).`);
    const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
    const wasmBinary = new Uint8Array(await new Response(decoded).arrayBuffer());
    const worker = hosting === 'worker';
    const runtimeUrl = new URL(`${folder}haylen.js`, location.href).href;
    if (plugins.plugins.length) this.mapPlugins(plugins);

    window.Module = {
      canvas: document.querySelector('canvas'),
      wasmBinary,
      locateFile: (file) => new URL(folder + file, location.href).href,
      onAbort: (message) => this.send('fatal', { message: String(message) }),
      haylen: {
        ...(worker ? { hosting: 'worker', runtimeUrl } : {}),
        development: true,
        projectBudget: PreviewHost.projectBudget,
        // Playground saves stay apart from the gallery samples served by the same origin.
        storageNamespace: 'playground',
        // The empty page before the first run tells that it has nothing to play.
        onLog: (level, line) => {
          if (this.ran || level === 'warning' || level === 'error') this.send('log', { level, line });
        },
        onStarted: (app) => this.send('started', app),
        onStopped: (stopped) => this.send('stopped', stopped ?? {}),
        onError: (error) => this.send('error', error),
        onLogPoint: (hit) => this.send('logPoint', hit),
        onStats: (stats) => this.send('stats', stats),
      },
    };

    const script = document.createElement('script');
    script.src = worker ? `${folder}haylen-page.js` : runtimeUrl;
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
  mapPlugins({ plugins, files }) {
    this.pluginFiles = files;
    const modules = plugins.filter((plugin) => plugin.module);
    if (!modules.length) return;
    if (!navigator.serviceWorker?.controller)
      throw new Error(
        'Plugins with a web part load through the offline files of the playground, which this tab has not installed. Reload the page, then press Play.',
      );
    const imports = Object.fromEntries(
      modules.map((plugin) => [`haylen-plugin:${plugin.id}`, this.pluginAddress(plugin.module)]),
    );
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({ imports });
    document.head.append(map);
  }

  pluginAddress(path) {
    return new URL(`./${PreviewHost.pluginFiles}/${this.token}/${path}`, location.href).href;
  }

  // The request takes the web module of a plugin by its address and its engine part by its bytes.
  // The scripts of the SDKs that a plugin adds to the page run before its web module.
  async loadPlugins({ plugins, files }) {
    const addresses = new Map();
    for (const plugin of plugins) for (const script of plugin.scripts) this.loadScript(script, addresses);
    await Promise.all(addresses.values());

    await this.request('plugins', {
      plugins: plugins.map(({ id, module, engineModule, parameters, userActivation }) => ({
        id,
        parameters,
        userActivation,
        ...(module ? { module: this.pluginAddress(module) } : {}),
        ...(engineModule ? { engineModule: files.get(engineModule) } : {}),
      })),
    });
  }

  // Scripts of one address load once, in the order that the plugins name them.
  loadScript({ file, src, integrity }, addresses) {
    const address = file ? this.pluginAddress(file) : src;
    if (addresses.has(address)) return;
    const element = document.createElement('script');
    element.src = address;
    element.async = false;
    if (integrity) {
      element.integrity = integrity;
      element.crossOrigin = 'anonymous';
    }
    addresses.set(
      address,
      new Promise((resolve, reject) => {
        element.onload = resolve;
        element.onerror = () =>
          reject(
            new Error(
              `The script ${file ?? src} of a plugin did not load. Check its address and its integrity hash in plugin.json.`,
            ),
          );
      }),
    );
    document.head.append(element);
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
