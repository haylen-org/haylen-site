// The log points of the project: lines whose message the player writes when they run. They belong
// to the text of the editor, so they move with its lines, and they save with the workspace.
export class LogPoints {
  constructor(onChange) {
    this.onChange = onChange;
    this.files = new Map();
  }

  restore(saved) {
    this.files = new Map(
      (saved ?? []).map(([path, points]) => [path, points.map((point) => LogPoints.create(point))]),
    );
  }

  snapshot() {
    return [...this.files].map(([path, points]) => [
      path,
      points.map(({ line, message, condition, hitCount }) => ({ line, message, condition, hitCount })),
    ]);
  }

  // The `state` tells whether the player took the log point: `waiting` until it did, `set`, or
  // `refused` with the `reason`.
  static create({ line, message, condition = '', hitCount = '' }) {
    return { line, message, condition, hitCount, state: 'waiting', reason: '' };
  }

  static accepts(path) {
    return path.endsWith('.lua');
  }

  at(path) {
    return this.files.get(path) ?? [];
  }

  find(path, line) {
    return this.at(path).find((point) => point.line === line);
  }

  // A line holds one log point, so a new one takes the place of the one there.
  set(path, values) {
    const points = this.at(path).filter((point) => point.line !== values.line);
    points.push(LogPoints.create(values));
    points.sort((a, b) => a.line - b.line);
    this.files.set(path, points);
    this.onChange(path);
  }

  remove(path, line) {
    this.keep(
      path,
      this.at(path).filter((point) => point.line !== line),
    );
    this.onChange(path);
  }

  keep(path, points) {
    if (points.length) this.files.set(path, points);
    else this.files.delete(path);
  }

  // An edit moved the lines of a file: `lineAfter` answers the new number of a line. Two log
  // points that an edit joined on one line leave the first one there.
  move(path, lineAfter) {
    const points = this.at(path);
    if (!points.length) return;
    const taken = new Set();
    const moved = [];
    for (const point of points) {
      const line = lineAfter(point.line);
      if (taken.has(line)) continue;
      taken.add(line);
      moved.push(line === point.line ? point : LogPoints.create({ ...point, line }));
    }
    if (moved.length === points.length && moved.every((point, index) => point === points[index])) return;
    this.keep(path, moved);
    this.onChange(path);
  }

  // A file or a folder of the project took another path.
  rename(from, to) {
    this.files = new Map(
      [...this.files].map(([path, points]) =>
        path === from || path.startsWith(`${from}/`)
          ? [to + path.slice(from.length), points]
          : [path, points],
      ),
    );
  }

  // Leaves out the log points of files that the project no longer holds.
  prune(files) {
    for (const path of [...this.files.keys()])
      if (!files.has(path) || !LogPoints.accepts(path)) this.files.delete(path);
  }

  forgetStates() {
    for (const points of this.files.values())
      for (const point of points) Object.assign(point, { state: 'waiting', reason: '' });
  }
}
