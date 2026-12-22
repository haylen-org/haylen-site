// The inspector of the running project: the values that the `inspect` request of the editor
// contract lists, read without running code of the project, each branch read when it opens.
export class InspectorPanel {
  constructor({ inspect }) {
    this.inspect = inspect;
    this.element = document.querySelector('#inspector');
    this.status = document.querySelector('#inspector-status');
    this.running = false;
    document.querySelector('#refresh-inspector').addEventListener('click', () => this.refresh());
  }

  setRunning(running) {
    this.running = running;
    document.querySelector('#refresh-inspector').disabled = !running;
    if (!running) {
      this.element.replaceChildren();
      this.status.textContent = 'Press Play, then Refresh to see the values of the running project.';
    }
  }

  async refresh() {
    if (!this.running) return;
    this.status.textContent = 'Reading the project…';
    const list = await this.read('');
    if (!list) return;
    this.element.replaceChildren(list);
    this.status.textContent = '';
  }

  // Answers the list of the entries at a path, or nothing when the project could not answer,
  // which the status tells.
  async read(path) {
    try {
      const { entries } = await this.inspect(path);
      const list = document.createElement('ul');
      list.className = 'pg-inspector-list';
      for (const entry of entries) list.append(this.item(path, entry));
      if (!entries.length) list.append(this.note('Empty'));
      return list;
    } catch (error) {
      if (error.code !== 'ended') this.status.textContent = error.message;
      return null;
    }
  }

  note(text) {
    const item = document.createElement('li');
    item.className = 'pg-inspector-note';
    item.textContent = text;
    return item;
  }

  label(entry) {
    const label = document.createElement('span');
    const key = document.createElement('b');
    key.textContent = String(entry.key);
    const type = document.createElement('i');
    type.textContent = entry.type;
    const value = document.createElement('span');
    value.textContent = entry.value;
    label.append(key, ' ', type, ' ', value);
    if (entry.unit) label.append(` ${entry.unit}`);
    if (entry.hint) label.title = entry.hint;
    return label;
  }

  item(parent, entry) {
    const item = document.createElement('li');
    if (!entry.expandable) {
      item.append(this.label(entry));
      return item;
    }
    const path = parent ? `${parent}.${entry.key}` : String(entry.key);
    const branch = document.createElement('details');
    const summary = document.createElement('summary');
    summary.append(this.label(entry));
    branch.append(summary);
    branch.addEventListener('toggle', async () => {
      if (!branch.open || branch.dataset.read) return;
      branch.dataset.read = 'true';
      const list = await this.read(path);
      if (list) branch.append(list);
      else delete branch.dataset.read;
    });
    item.append(branch);
    return item;
  }
}
