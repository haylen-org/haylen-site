// The console of the preview: the log of the project, its error records with the place of each
// frame, and a line that runs a command of the developer console of the running project through
// the editor contract.
export class ConsolePanel {
  static maxRows = 200;
  static maxHistory = 50;

  constructor({ hasFile, reveal, run }) {
    this.hasFile = hasFile;
    this.reveal = reveal;
    this.run = run;
    this.element = document.querySelector('#console');
    this.count = document.querySelector('#console-count');
    this.input = document.querySelector('#console-input');
    this.history = [];
    this.recall = 0;

    document.querySelector('#clear-console').addEventListener('click', () => this.clear());
    document.querySelector('#console-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.submit();
    });
    this.input.addEventListener('keydown', (event) => this.browseHistory(event));
  }

  clear() {
    this.element.replaceChildren();
    this.count.textContent = '0';
  }

  // Lets the person type into the console only while a project runs.
  setAvailable(available) {
    this.input.disabled = !available;
    this.input.placeholder = available ? 'Type a command, such as help' : 'Press Play to use the console';
  }

  row(level) {
    this.element.querySelector('.pg-console-welcome')?.remove();
    const row = document.createElement('div');
    row.className = 'pg-log ' + level;
    const time = document.createElement('time');
    time.textContent = new Date().toLocaleTimeString('en', { hour12: false });
    row.append(time);
    return row;
  }

  append(row) {
    this.element.append(row);
    while (this.element.children.length > ConsolePanel.maxRows) this.element.firstElementChild.remove();
    this.count.textContent = this.element.children.length;
    this.element.scrollTop = this.element.scrollHeight;
  }

  log(message, level = 'info') {
    const row = this.row(level);
    row.append(document.createTextNode(message));
    this.append(row);
  }

  // A link to a place of the project, or plain text for a place outside it.
  place(file, line, text) {
    if (!file || !this.hasFile(file)) return document.createTextNode(text);
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = text;
    link.addEventListener('click', () => this.reveal(file, line));
    return link;
  }

  // A line with a log point ran, with the text of its message.
  logPoint({ path, line, message }) {
    const row = this.row('info');
    row.append(this.place(path, line, `${path}:${line}`), document.createTextNode(` ${message}`));
    this.append(row);
  }

  // An error record of the player: what happened, where, and the frames of its stack.
  error(record) {
    const row = this.row('error');
    const where = record.file ? `${record.file}:${record.line}` : '';
    row.append(document.createTextNode(record.message || 'The project reported an error.'));
    if (where) row.append(document.createTextNode(' '), this.place(record.file, record.line, where));
    const frames = (record.frames ?? []).filter((frame) => frame.kind === 'script');
    if (frames.length) {
      const stack = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = `Stack, ${frames.length} ${frames.length === 1 ? 'frame' : 'frames'}`;
      stack.append(summary);
      for (const frame of frames) {
        const item = document.createElement('p');
        const name = frame.function || 'main chunk';
        item.append(
          document.createTextNode(`${name} `),
          this.place(frame.source, frame.line, `${frame.source}:${frame.line}`),
        );
        stack.append(item);
      }
      row.append(stack);
    } else if (record.traceback) {
      const trace = document.createElement('pre');
      trace.textContent = record.traceback;
      row.append(trace);
    }
    this.append(row);
  }

  async submit() {
    const line = this.input.value.trim();
    if (!line) return;
    this.history = [...this.history.filter((entry) => entry !== line), line].slice(-ConsolePanel.maxHistory);
    this.recall = this.history.length;
    this.input.value = '';
    this.log(`> ${line}`, 'input');
    try {
      const { ok, output } = await this.run(line);
      if (output) this.log(output, ok ? 'info' : 'error');
    } catch (error) {
      if (error.code !== 'ended') this.log(error.message, 'error');
    }
  }

  browseHistory(event) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (!this.history.length) return;
    event.preventDefault();
    this.recall = Math.max(
      0,
      Math.min(this.history.length, this.recall + (event.key === 'ArrowUp' ? -1 : 1)),
    );
    this.input.value = this.history[this.recall] ?? '';
  }
}
