// What this browser offers the playground, checked once when the editor opens. Every control
// that needs a missing feature names it with `data-capability` and stays visible but unavailable,
// with a short hint that shows on hover, focus, tap and click.
export class Capabilities {
  static probeTimeout = 3000;

  static async detect({ playerAvailable }) {
    const workerHosting = await Capabilities.workerHosting();
    return new Capabilities({
      player: playerAvailable
        ? Capabilities.available()
        : Capabilities.missing(
            'Play needs the Haylen player, which this version of the playground does not include.',
          ),
      decompression:
        typeof DecompressionStream === 'function'
          ? Capabilities.available()
          : Capabilities.missing(
              'Play needs a browser that can unpack compressed downloads. Update your browser.',
            ),
      workerHosting,
      clipboard: navigator.clipboard?.writeText
        ? Capabilities.available()
        : Capabilities.missing('Copying needs clipboard access, which browsers give only to secure pages.'),
      camera:
        isSecureContext && navigator.mediaDevices?.getUserMedia
          ? Capabilities.available()
          : Capabilities.missing('Scanning needs a camera and a secure page. Enter the URL instead.'),
      folders:
        'webkitdirectory' in HTMLInputElement.prototype
          ? Capabilities.available()
          : Capabilities.missing(
              'This browser cannot choose folders. Drop the folder on the file list instead.',
            ),
      serviceWorker:
        'serviceWorker' in navigator
          ? Capabilities.available()
          : Capabilities.missing(
              'This browser cannot keep the playground offline or load the web part of a plugin.',
            ),
      storage:
        typeof indexedDB === 'object'
          ? Capabilities.available()
          : Capabilities.missing('This browser cannot save projects. Use Export ZIP to keep your work.'),
      debugger: Capabilities.missing(
        'The playground cannot stop at breakpoints or step through code. Use log messages, the console and the inspector, or debug the project with Haylen on your computer.',
      ),
    });
  }

  static available() {
    return { available: true, reason: '' };
  }

  static missing(reason) {
    return { available: false, reason };
  }

  // The Worker mode of the runtime draws from a dedicated worker into the canvas, which needs
  // the transfer of the canvas and the animation frames of workers with WebGPU or WebGL2 there.
  // Only a worker can tell, so a small one answers once.
  static workerHosting() {
    const missing = Capabilities.missing(
      'This browser runs projects on the page, so a project that never ends its work freezes the playground until the tab reloads.',
    );
    if (
      typeof Worker !== 'function' ||
      typeof OffscreenCanvas !== 'function' ||
      !('transferControlToOffscreen' in HTMLCanvasElement.prototype)
    )
      return Promise.resolve(missing);

    const source = `self.postMessage(typeof requestAnimationFrame === 'function' && (Boolean(self.navigator.gpu) || Boolean(new OffscreenCanvas(1, 1).getContext('webgl2'))));`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    return new Promise((resolve) => {
      const worker = new Worker(url);
      const finish = (supported) => {
        clearTimeout(timer);
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve(supported ? Capabilities.available() : missing);
      };
      const timer = setTimeout(() => finish(false), Capabilities.probeTimeout);
      worker.onmessage = ({ data }) => finish(data === true);
      worker.onerror = () => finish(false);
    });
  }

  constructor(features) {
    this.features = Object.freeze(features);
    this.hint = document.querySelector('#capability-hint');
    this.hintTimer = 0;
  }

  has(name) {
    return this.features[name].available;
  }

  reason(name) {
    return this.features[name].reason;
  }

  // Marks every control of a missing feature inside `root`, now and for controls made later.
  apply(root = document) {
    for (const control of root.querySelectorAll('[data-capability]')) this.mark(control);
  }

  mark(control) {
    const missing = control.dataset.capability.split(' ').find((name) => !this.has(name));
    if (!missing) return;
    control.setAttribute('aria-disabled', 'true');
    control.classList.add('is-unavailable');
    control.dataset.unavailableReason = this.reason(missing);
    if (control.dataset.hintBound) return;
    control.dataset.hintBound = 'true';
    control.addEventListener('click', (event) => this.refuse(event), { capture: true });
    control.addEventListener('pointerenter', () => this.showHint(control));
    control.addEventListener('focus', () => this.showHint(control));
    control.addEventListener('pointerleave', () => this.hideHint());
    control.addEventListener('blur', () => this.hideHint());
  }

  refuse(event) {
    const control = event.currentTarget;
    if (control.getAttribute('aria-disabled') !== 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.showHint(control);
  }

  showHint(control) {
    const reason = control.dataset.unavailableReason;
    if (!reason || !this.hint) return;
    clearTimeout(this.hintTimer);
    this.hint.textContent = reason;
    this.hint.hidden = false;
    if (typeof this.hint.showPopover === 'function' && !this.hint.matches(':popover-open'))
      this.hint.showPopover();
    const box = control.getBoundingClientRect();
    const width = this.hint.offsetWidth;
    const left = Math.max(8, Math.min(box.left + box.width / 2 - width / 2, innerWidth - width - 8));
    const below = box.bottom + 8 + this.hint.offsetHeight < innerHeight;
    this.hint.style.left = `${left}px`;
    this.hint.style.top = `${below ? box.bottom + 8 : box.top - 8 - this.hint.offsetHeight}px`;
    this.hintTimer = setTimeout(() => this.hideHint(), 5000);
  }

  hideHint() {
    clearTimeout(this.hintTimer);
    if (!this.hint || this.hint.hidden) return;
    if (typeof this.hint.hidePopover === 'function' && this.hint.matches(':popover-open'))
      this.hint.hidePopover();
    this.hint.hidden = true;
  }
}
