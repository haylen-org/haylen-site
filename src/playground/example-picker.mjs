export class ExamplePicker {
  constructor(projects, onChoose) {
    this.projects = projects;
    this.onChoose = onChoose;
    this.dialog = document.querySelector('#examples-dialog');
    this.list = document.querySelector('#example-list');
    this.status = document.querySelector('#example-status');
    this.card = document.querySelector('#example-card');
    this.codeDialog = document.querySelector('#example-qr-dialog');
    this.codeTitle = document.querySelector('#example-qr-title');
    this.codeImage = document.querySelector('#example-qr-image');
    this.codeDownload = document.querySelector('#example-qr-download');
    this.codeStatus = document.querySelector('#example-qr-status');
    this.request = 0;

    this.codeImage.addEventListener('error', () => {
      this.codeImage.hidden = true;
      this.codeStatus.textContent = 'The QR code could not load.';
    });
  }

  async open() {
    const request = ++this.request;
    this.list.replaceChildren();
    this.status.textContent = 'Loading examples…';
    this.dialog.showModal();
    try {
      const catalog = await this.projects.catalog();
      if (!this.dialog.open || request !== this.request) return;
      this.list.replaceChildren(...catalog.projects.map((example) => this.createCard(example)));
      this.status.textContent = '';
    } catch (error) {
      if (this.dialog.open && request === this.request) this.status.textContent = error.message;
    }
  }

  createCard(example) {
    const card = this.card.content.cloneNode(true);
    card.querySelector('img').src = `./${example.directory}/${example.preview}`;
    card.querySelector('.pg-example-category').textContent = example.category;
    card.querySelector('.pg-example-name').textContent = example.name;
    card.querySelector('.pg-example-description').textContent = example.description;

    const load = card.querySelector('.pg-example-load');
    load.setAttribute('aria-label', `Load ${example.name}`);
    load.addEventListener('click', () => {
      this.dialog.close();
      this.onChoose(example);
    });

    const code = card.querySelector('.pg-example-code');
    code.setAttribute('aria-label', `Show QR code for ${example.name}`);
    code.addEventListener('click', () => this.showCode(example));
    return card;
  }

  showCode(example) {
    this.codeTitle.textContent = `Run ${example.name}`;
    this.codeImage.alt = `QR code for the ${example.name} project ZIP`;
    this.codeImage.src = example.qr;
    this.codeImage.hidden = false;
    this.codeStatus.textContent = '';
    this.codeDownload.href = example.archive;
    this.codeDialog.showModal();
  }
}
