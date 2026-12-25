// The editor side of the preview frame. It authenticates the frame once, then uses a private
// MessagePort, so cross-frame focus transitions cannot interfere with source checks on later
// requests. Requests answer promises, and events of the player reach `onEvent`.
export class PlayerBridge {
  // How long a preview may take to end its runtime, which saves its user data first.
  static disposeTimeout = 5000;

  constructor(onEvent) {
    this.onEvent = onEvent;
    this.requests = new Map();
    this.nextRequest = 1;
    window.addEventListener('message', (event) => this.connect(event));
  }

  start(boot, container) {
    this.close();
    this.session = crypto.randomUUID();
    this.boot = boot;
    this.frame = document.createElement('iframe');
    this.frame.title = 'Haylen project preview';
    this.frame.id = 'runtime-frame';
    this.frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
    this.frame.allow = 'autoplay; fullscreen; clipboard-read; clipboard-write';
    this.frame.src = `./runtime#${this.session}`;
    container.append(this.frame);
    return this.frame;
  }

  connect({ source, origin, data }) {
    if (
      !this.frame ||
      source !== this.frame.contentWindow ||
      origin !== location.origin ||
      data?.haylenPlayground !== this.session ||
      data.type !== 'ready' ||
      !this.boot
    )
      return;
    const channel = new MessageChannel();
    const session = this.session;
    this.port = channel.port1;
    this.port.onmessage = ({ data: message }) => {
      if (session !== this.session) return;
      if (message.type === 'answer') this.answer(message);
      else this.onEvent(message);
    };
    const transfer = [channel.port2, this.boot.bytes.buffer];
    this.frame.contentWindow.postMessage(
      { haylenPlayground: this.session, type: 'boot', detail: this.boot },
      location.origin,
      transfer,
    );
    this.boot = undefined;
  }

  get running() {
    return Boolean(this.frame);
  }

  request(method, params = {}) {
    if (!this.port) return Promise.reject(new Error('The preview is not running. Press Play first.'));
    return new Promise((resolve, reject) => {
      const id = this.nextRequest++;
      this.requests.set(id, { resolve, reject });
      this.port.postMessage({ id, method, params });
    });
  }

  answer({ id, ok, result, error }) {
    const request = this.requests.get(id);
    this.requests.delete(id);
    if (!request) return;
    if (ok) request.resolve(result);
    else request.reject(Object.assign(new Error(error.message), { code: error.code }));
  }

  // Ends the runtime before the frame goes away, so the user data of the project reaches its
  // database. Answers nothing when it ended, or the sentence that tells why the data it had not
  // saved yet is lost: a failure, or a runtime that did not end within the bound.
  async stop() {
    if (!this.port) {
      this.close();
      return null;
    }
    let timer;
    const bound = new Promise((resolve) => {
      timer = setTimeout(
        () => resolve(`The preview did not end within ${PlayerBridge.disposeTimeout / 1000} seconds.`),
        PlayerBridge.disposeTimeout,
      );
    });
    // A runtime that tells it stopped before it answers ended the preview, which is a success.
    const disposed = this.request('dispose').then(
      () => null,
      (error) => (error.code === 'ended' ? null : error.message),
    );
    const problem = await Promise.race([disposed, bound]);
    clearTimeout(timer);
    this.close();
    return problem;
  }

  // Ends at once a runtime of the Worker mode whose project stopped answering.
  async terminate() {
    try {
      await this.request('terminate');
    } finally {
      this.close();
    }
  }

  close() {
    for (const request of this.requests.values())
      request.reject(Object.assign(new Error('The preview ended.'), { code: 'ended' }));
    this.requests.clear();
    this.port?.close();
    this.port = undefined;
    this.frame?.remove();
    this.frame = undefined;
    this.boot = undefined;
    this.session = undefined;
  }
}
