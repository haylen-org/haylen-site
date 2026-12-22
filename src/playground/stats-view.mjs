// The line under the preview with the statistics that the player reports about once a second:
// the frame rate and time, the counters of rendering, and the audio output. Every counter of the
// frame composer and of each renderer shows in the tooltip of the line.
export class StatsView {
  constructor() {
    this.element = document.querySelector('#render-stats');
  }

  reset(text) {
    this.element.textContent = text;
    this.element.removeAttribute('title');
  }

  static audio(audio) {
    if (!audio?.available) return 'No sound';
    return `Audio ${audio.state}, ${Math.round(audio.bufferedMilliseconds)} ms ahead`;
  }

  // The counters of the frame composer and of each renderer, flattened into lines.
  static counters(rendering, prefix = '') {
    const lines = [];
    for (const [name, value] of Object.entries(rendering ?? {})) {
      if (value && typeof value === 'object') lines.push(...StatsView.counters(value, `${prefix}${name} `));
      else lines.push(`${prefix}${name}: ${value}`);
    }
    return lines;
  }

  show(stats) {
    const rendering = stats.rendering ?? {};
    const parts = [
      `${Math.round(stats.fps)} FPS`,
      `${stats.frameMilliseconds.toFixed(1)} ms`,
      ...(rendering.drawCalls === undefined ? [] : [`${rendering.drawCalls} draws`]),
      ...(rendering.passes === undefined ? [] : [`${rendering.passes} passes`]),
      StatsView.audio(stats.audio),
    ];
    this.element.textContent = parts.join(' · ');
    this.element.title = [
      `Average frame: ${stats.averageMilliseconds.toFixed(1)} ms`,
      ...StatsView.counters(rendering),
      `Assets cached: ${stats.assets}`,
      `Voices: ${stats.voices}`,
    ].join('\n');
  }
}
