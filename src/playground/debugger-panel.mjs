import { LogPoints } from './log-points.mjs';

const $ = (selector) => document.querySelector(selector);

// The debugger of the preview, through the requests of the editor contract: the log points of the
// project, the stack that the last error left with the values of each frame, and expressions that
// run in a frame or over the globals. A page cannot stop at a line, so nothing here halts the
// project, and everything works while it runs and while it is paused.
export class DebuggerPanel {
  constructor({ logPoints, request, reveal, isCurrent, onStates }) {
    this.logPoints = logPoints;
    this.request = request;
    this.reveal = reveal;
    // Whether the player runs the text of a file that the editor shows, so a line means the same.
    this.isCurrent = isCurrent;
    // The editor marks the log points that the player refused.
    this.onStates = onStates;
    this.available = false;
    this.frame = null;
    // Each reading of the last error, so an answer for an older error shows nothing.
    this.reading = 0;
    this.status = $('#debugger-status');
    this.form = $('#log-point-form');
    this.points = $('#log-points');
    this.watch = $('#watch-errors');
    this.stack = $('#error-stack');
    this.frames = $('#error-frames');
    this.values = $('#frame-values');
    this.expression = $('#evaluate-input');
    this.result = $('#evaluate-result');

    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.save();
    });
    this.watch.addEventListener('change', () => this.watchErrors());
    $('#evaluate-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.evaluate();
    });
    this.setAvailable(false);
  }

  setAvailable(available) {
    this.available = available;
    this.expression.disabled = !available;
    this.expression.placeholder = available ? 'player.speed * 2' : 'Press Play to evaluate code';
  }

  // Gives a player that has not run the project yet the log points and the watch of errors, so
  // they see its first line. A player without a debugger answers why, which the panel shows.
  async attach() {
    this.clearError();
    this.result.replaceChildren();
    this.logPoints.forgetStates();
    try {
      await this.request('watchErrors', { watch: this.watch.checked });
      this.status.textContent = '';
      this.setAvailable(true);
    } catch (error) {
      this.setAvailable(false);
      if (error.code !== 'ended') this.status.textContent = error.message;
      return;
    }
    await Promise.all([...this.logPoints.files.keys()].map((path) => this.send(path)));
  }

  // The project ended, so its values are gone, while the log points wait for the next run.
  detach() {
    if (!this.available) return;
    this.setAvailable(false);
    this.clearError();
    this.result.replaceChildren();
    this.logPoints.forgetStates();
    this.showPoints();
  }

  // The log points of a file changed in the editor. The lines count in the text of the editor, so
  // a file whose edits the player does not run yet waits for the update that brings them.
  changed(path) {
    this.showPoints();
    if (this.available && this.isCurrent(path)) this.send(path);
  }

  // The next update changes these files, so their log points take the lines of the new text.
  async follow(paths) {
    if (!this.available) return;
    for (const path of paths) if (LogPoints.accepts(path)) await this.send(path);
  }

  async send(path) {
    const points = this.logPoints.at(path);
    try {
      const answer = await this.request('setLogPoints', {
        path,
        logPoints: points.map(({ line, message, condition, hitCount }) => ({
          line,
          message,
          condition,
          hitCount,
        })),
      });
      answer.logPoints.forEach(({ set, reason }, index) =>
        Object.assign(points[index], { state: set ? 'set' : 'refused', reason: reason ?? '' }),
      );
    } catch (error) {
      if (error.code === 'ended') return;
      for (const point of points) Object.assign(point, { state: 'refused', reason: error.message });
    }
    this.showPoints();
  }

  // Fills the form for a line of the open file: with the log point there, or for a new one.
  edit(path, line) {
    const point = this.logPoints.find(path, line);
    const fields = this.form.elements;
    fields.file.value = path;
    fields.line.value = line;
    fields.message.value = point?.message ?? '';
    fields.condition.value = point?.condition ?? '';
    fields.hitCount.value = point?.hitCount ?? '';
    fields.message.focus();
  }

  // The form follows the cursor while the person has not started a log point.
  followCursor(path, line) {
    const fields = this.form.elements;
    if (fields.message.value || !LogPoints.accepts(path)) return;
    fields.file.value = path;
    fields.line.value = line;
  }

  save() {
    const fields = this.form.elements;
    const path = fields.file.value;
    if (!path) {
      this.status.textContent = 'Open a Lua file and choose a line first.';
      return;
    }
    this.status.textContent = '';
    this.logPoints.set(path, {
      line: Number(fields.line.value),
      message: fields.message.value.trim(),
      condition: fields.condition.value.trim(),
      hitCount: fields.hitCount.value.trim(),
    });
    for (const name of ['message', 'condition', 'hitCount']) fields[name].value = '';
  }

  button(text, action, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    if (label) button.setAttribute('aria-label', label);
    button.addEventListener('click', action);
    return button;
  }

  showPoints() {
    const rows = [];
    for (const [path, points] of this.logPoints.files)
      for (const point of points) rows.push(this.pointRow(path, point));
    this.points.replaceChildren(...rows);
    this.onStates();
  }

  pointRow(path, point) {
    const row = document.createElement('li');
    const place = `${path}:${point.line}`;
    const text = document.createElement('span');
    const details = [
      point.message,
      point.condition && `when ${point.condition}`,
      point.hitCount && `hits ${point.hitCount}`,
    ];
    text.textContent = details.filter(Boolean).join(' · ');
    row.append(
      this.button(place, () => this.reveal(path, point.line)),
      text,
      this.button('Edit', () => this.edit(path, point.line), `Edit the log point at ${place}`),
      this.button(
        'Remove',
        () => this.logPoints.remove(path, point.line),
        `Remove the log point at ${place}`,
      ),
    );
    if (point.state === 'refused' || (point.state === 'waiting' && this.available)) {
      const reason = document.createElement('small');
      reason.textContent =
        point.state === 'refused' ? point.reason : 'Waits until the project runs your latest edits.';
      row.append(reason);
    }
    return row;
  }

  async watchErrors() {
    if (!this.available) return;
    if (!this.watch.checked) this.clearError();
    try {
      await this.request('watchErrors', { watch: this.watch.checked });
    } catch (error) {
      if (error.code !== 'ended') this.status.textContent = error.message;
    }
  }

  clearError() {
    this.reading++;
    this.frame = null;
    this.status.textContent = '';
    this.stack.hidden = true;
    this.frames.replaceChildren();
    this.values.replaceChildren();
    this.showScope();
  }

  // Shows the stack that an error of the project left, when the player keeps it.
  async showError() {
    if (!this.available) return;
    this.clearError();
    if (!this.watch.checked) return;
    const reading = this.reading;
    try {
      const { message, frames } = await this.request('errorStack');
      if (reading !== this.reading) return;
      $('#error-message').textContent = message;
      this.frames.replaceChildren(...frames.map((frame) => this.frameRow(frame)));
      this.stack.hidden = false;
      const first = frames.findIndex((frame) => frame.path);
      if (first >= 0) await this.openFrame(frames[first], this.frames.children[first].firstChild);
    } catch (error) {
      if (error.code !== 'ended' && reading === this.reading) this.status.textContent = error.message;
    }
  }

  frameRow(frame) {
    const row = document.createElement('li');
    const where = frame.path ? ` ${frame.path}:${frame.line}` : '';
    const button = this.button(`${frame.function}${where}`, () => {
      if (frame.path) this.reveal(frame.path, frame.line);
      this.openFrame(frame, button);
    });
    row.append(button);
    return row;
  }

  // The values of a frame, and the frame that the expressions then see.
  async openFrame(frame, button) {
    const reading = this.reading;
    this.frame = frame;
    for (const other of this.frames.querySelectorAll('button'))
      other.setAttribute('aria-pressed', String(other === button));
    this.showScope();
    try {
      const { scopes } = await this.request('scopes', { frame: frame.frame });
      if (reading !== this.reading || this.frame !== frame) return;
      const branches = scopes.map((scope) => this.branch(DebuggerPanel.text(scope.name), scope.reference));
      this.values.replaceChildren(...branches);
      if (branches[0]) branches[0].firstChild.open = true;
    } catch (error) {
      if (error.code !== 'ended') this.status.textContent = error.message;
    }
  }

  showScope() {
    $('#evaluate-scope').textContent = this.frame ? `In ${this.frame.function}` : 'Globals';
  }

  static text(value) {
    const text = document.createElement('span');
    text.textContent = value;
    return text;
  }

  static label({ name, value, type }) {
    const label = document.createElement('span');
    if (name) {
      const key = document.createElement('b');
      key.textContent = name;
      label.append(key, ' ');
    }
    if (type) {
      const kind = document.createElement('i');
      kind.textContent = type;
      label.append(kind, ' ');
    }
    label.append(value);
    return label;
  }

  // A row of a value, which reads the values inside it when it opens.
  branch(label, reference) {
    const item = document.createElement('li');
    if (!reference) {
      item.append(label);
      return item;
    }
    const branch = document.createElement('details');
    const summary = document.createElement('summary');
    summary.append(label);
    branch.append(summary);
    branch.addEventListener('toggle', async () => {
      if (!branch.open || branch.dataset.read) return;
      branch.dataset.read = 'true';
      branch.append(await this.read(reference));
    });
    item.append(branch);
    return item;
  }

  async read(reference) {
    const list = document.createElement('ul');
    list.className = 'pg-inspector-list';
    try {
      const { variables } = await this.request('variables', { reference });
      for (const entry of variables) list.append(this.branch(DebuggerPanel.label(entry), entry.reference));
      if (!variables.length) list.append(DebuggerPanel.note('Empty'));
    } catch (error) {
      list.append(DebuggerPanel.note(error.message));
    }
    return list;
  }

  static note(text) {
    const item = document.createElement('li');
    item.className = 'pg-inspector-note';
    item.textContent = text;
    return item;
  }

  // The value of an expression opens until the next one runs, so the panel shows the last alone.
  async evaluate() {
    const expression = this.expression.value.trim();
    if (!expression || !this.available) return;
    const params = this.frame ? { expression, frame: this.frame.frame } : { expression };
    try {
      const { value, type, reference } = await this.request('evaluate', params);
      const label = DebuggerPanel.label({ name: expression, value: value || 'Done', type });
      this.result.replaceChildren(this.branch(label, reference));
    } catch (error) {
      if (error.code !== 'ended') this.result.replaceChildren(DebuggerPanel.note(error.message));
    }
  }
}
