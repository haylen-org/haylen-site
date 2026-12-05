import { downloadProject, projectZipUrl } from './project-download.mjs';
import { QrScanner } from './qr-scanner.mjs';

export class ProjectLinkDialog {
  constructor(onReady) {
    this.onReady = onReady;
    this.dialog = document.querySelector('#project-link-dialog');
    this.form = this.dialog.querySelector('form');
    this.title = this.dialog.querySelector('h2');
    this.description = this.dialog.querySelector('#project-link-description');
    this.address = this.form.querySelector('#project-link-url');
    this.urlFields = this.form.querySelector('#project-link-fields');
    this.camera = this.form.querySelector('#project-link-camera');
    this.cameraFrame = this.camera.querySelector('.pg-camera-frame');
    this.cameraStatus = this.camera.querySelector('[role="status"]');
    this.error = this.form.querySelector('[role="alert"]');
    this.progress = this.form.querySelector('progress');
    this.downloadStatus = this.form.querySelector('#project-link-status');
    this.submit = this.form.querySelector('[type="submit"]');
    this.toggle = this.form.querySelector('#project-link-toggle');
    this.retry = this.form.querySelector('#project-link-retry');
    this.scanner = new QrScanner(this.camera.querySelector('video'));

    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!this.urlFields.hidden) this.download();
    });
    this.address.addEventListener('input', () => this.clearError());
    this.form.querySelector('#project-link-cancel').addEventListener('click', () => this.dialog.close());
    this.toggle.addEventListener('click', () => (this.camera.hidden ? this.scan() : this.useUrl()));
    this.retry.addEventListener('click', () => this.scan());
    this.dialog.addEventListener('close', () => {
      if (!this.dialog.open) this.stop();
    });
    window.addEventListener('pagehide', () => {
      if (this.dialog.open) this.dialog.close();
      this.stop();
    });
  }

  open(scan) {
    this.stop();
    this.address.value = '';
    this.dialog.showModal();
    if (scan) this.scan();
    else this.useUrl();
  }

  stop() {
    this.scanner.stop();
    this.controller?.abort();
    this.controller = null;
    this.setDownloading(false);
  }

  clearError() {
    this.error.textContent = '';
    this.address.removeAttribute('aria-invalid');
  }

  useUrl() {
    this.scanner.stop();
    this.clearError();
    this.title.textContent = 'Open from URL';
    this.description.textContent = 'Enter a link to a Haylen project ZIP.';
    this.camera.hidden = this.retry.hidden = true;
    this.urlFields.hidden = this.submit.hidden = false;
    this.toggle.textContent = 'Scan instead';
    this.address.focus();
  }

  scan() {
    this.clearError();
    this.title.textContent = 'Scan a QR code';
    this.description.textContent = 'Frame a QR code that points to a Haylen project ZIP.';
    this.camera.hidden = false;
    this.cameraFrame.dataset.active = 'false';
    this.urlFields.hidden = this.submit.hidden = this.retry.hidden = true;
    this.toggle.textContent = 'Enter URL';
    this.cameraStatus.textContent = 'Requesting camera access…';
    this.toggle.focus();

    this.scanner.start({
      ready: () => {
        this.cameraFrame.dataset.active = 'true';
        this.cameraStatus.textContent = 'Looking for a QR code…';
      },
      found: (value) => {
        try {
          this.address.value = projectZipUrl(value);
        } catch {
          this.scanFailed('This QR code does not contain a project ZIP URL.');
          return;
        }
        this.useUrl();
        this.description.textContent = 'QR code read. Review the ZIP address before continuing.';
        this.submit.focus();
      },
      failed: (message) => this.scanFailed(message),
    });
  }

  scanFailed(message) {
    this.cameraFrame.dataset.active = 'false';
    this.cameraStatus.textContent = '';
    this.error.textContent = message;
    this.retry.hidden = false;
  }

  setDownloading(downloading) {
    this.address.readOnly = this.toggle.disabled = this.submit.disabled = downloading;
    this.submit.textContent = downloading ? 'Checking ZIP…' : 'Continue';
    this.progress.hidden = !downloading;
    this.progress.removeAttribute('value');
    this.downloadStatus.textContent = downloading ? 'Downloading project…' : '';
  }

  async download() {
    if (this.controller) return;
    this.clearError();

    let url;
    try {
      url = projectZipUrl(this.address.value);
    } catch (error) {
      this.error.textContent = error.message;
      this.address.setAttribute('aria-invalid', 'true');
      this.address.focus();
      return;
    }

    const controller = new AbortController();
    this.controller = controller;
    this.address.value = url;
    this.setDownloading(true);
    let next;
    try {
      next = await downloadProject(url, controller.signal, (size, total) => {
        if (size < total) this.progress.value = size / total;
        else this.progress.removeAttribute('value');
        if (size === total) this.downloadStatus.textContent = 'Checking project files…';
      });
    } catch (error) {
      if (this.controller !== controller || !this.dialog.open) return;
      this.error.textContent = error.message;
    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this.setDownloading(false);
      }
    }

    if (!next || controller.signal.aborted || !this.dialog.open) return;
    this.dialog.close();
    await this.onReady(next);
  }
}
