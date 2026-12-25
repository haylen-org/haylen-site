import { basicSetup, EditorView } from 'codemirror';
import { EditorState, StateEffect } from '@codemirror/state';
import { gutter, GutterMarker } from '@codemirror/view';
import { search } from '@codemirror/search';
import { StreamLanguage, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { javascript } from '@codemirror/legacy-modes/mode/javascript';
import { xml } from '@codemirror/legacy-modes/mode/xml';
import { css } from '@codemirror/legacy-modes/mode/css';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, setDiagnostics } from '@codemirror/lint';
import { LogPoints } from './log-points.mjs';
import { encoder, isText } from './project.mjs';
import { SearchPanel } from './search-panel.mjs';

const $ = (selector) => document.querySelector(selector);

// The mark of a log point beside its line, hollow when the player refused it.
class LogPointMarker extends GutterMarker {
  constructor(refused) {
    super();
    this.refused = refused;
  }

  eq(other) {
    return this.refused === other.refused;
  }

  toDOM() {
    const mark = document.createElement('span');
    mark.textContent = this.refused ? '○' : '●';
    return mark;
  }
}

// The open file: a CodeMirror state for each text file, kept while the file stays in the
// project, or a preview of an asset. Edits go into the canonical project at once.
export class CodeEditor {
  static editableBytes = 1024 * 1024;
  static images = {
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
  };

  static logPointsChanged = StateEffect.define();

  static theme = EditorView.theme(
    {
      '.pg-log-points': { minWidth: '16px', cursor: 'pointer', color: '#f0cf91', textAlign: 'center' },
      '&': { color: '#c8d7ea', backgroundColor: '#0d131d' },
      '.cm-content': { caretColor: '#9dafff' },
      '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#162333' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: '#334575 !important',
      },
      '.cm-cursor': { borderLeftColor: '#9dafff' },
      '.cm-panels, .cm-tooltip': { backgroundColor: '#141720', color: '#e2e6f1', borderColor: '#2b3040' },
    },
    { dark: true },
  );

  static highlights = syntaxHighlighting(
    HighlightStyle.define([
      { tag: tags.keyword, color: '#c4a3ed' },
      { tag: tags.string, color: '#a8cfb6' },
      { tag: tags.comment, color: '#6c819b', fontStyle: 'italic' },
      { tag: tags.number, color: '#e6b986' },
      { tag: tags.function(tags.variableName), color: '#91baff' },
      { tag: tags.operator, color: '#c6a8eb' },
      { tag: tags.propertyName, color: '#91c6e5' },
      { tag: tags.bool, color: '#dcacdf' },
    ]),
  );

  static language(path) {
    const lower = path.toLowerCase();
    if (lower.endsWith('.lua')) return StreamLanguage.define(lua);
    if (lower.endsWith('.json')) return [json(), linter(jsonParseLinter())];
    if (/\.(js|mjs|ts)$/.test(lower)) return StreamLanguage.define(javascript);
    if (/\.(svg|xml|html)$/.test(lower)) return StreamLanguage.define(xml);
    if (lower.endsWith('.css')) return StreamLanguage.define(css);
    return [];
  }

  constructor({ workspace, logPoints, onEdit, onChange, onCursor, onLogPoint, notify }) {
    this.workspace = workspace;
    this.logPoints = logPoints;
    this.onEdit = onEdit;
    this.onChange = onChange;
    this.onCursor = onCursor;
    this.onLogPoint = onLogPoint;
    this.notify = notify;
    this.project = null;
    this.active = '';
    this.view = undefined;
    this.assetUrl = undefined;
    this.states = new Map();
    $('#close-file').addEventListener('click', () => this.close());
  }

  use(project) {
    this.project = project;
  }

  // The states of files that moved or left describe files the project no longer holds. The view
  // goes with them, since closing or opening a file keeps the state of the view that shows.
  forget() {
    this.states.clear();
    this.view?.destroy();
    this.view = undefined;
  }

  isTextFile(path) {
    return isText(path) && this.project.files.get(path).length <= CodeEditor.editableBytes;
  }

  // The gutter of the log points, before the line numbers, where a click opens the one of a line.
  logPointGutter(path) {
    if (!LogPoints.accepts(path)) return [];
    const lineOf = (view, block) => view.state.doc.lineAt(block.from).number;
    return gutter({
      class: 'pg-log-points',
      lineMarker: (view, block) => {
        const point = this.logPoints.find(path, lineOf(view, block));
        return point ? new LogPointMarker(point.state === 'refused') : null;
      },
      lineMarkerChange: (update) =>
        update.transactions.some((transaction) =>
          transaction.effects.some((effect) => effect.is(CodeEditor.logPointsChanged)),
        ),
      domEventHandlers: {
        mousedown: (view, block) => {
          this.onLogPoint(path, lineOf(view, block));
          return true;
        },
      },
    });
  }

  showLogPoints() {
    this.view?.dispatch({ effects: CodeEditor.logPointsChanged.of(null) });
  }

  makeState(path) {
    return EditorState.create({
      doc: this.project.text(path),
      extensions: [
        this.logPointGutter(path),
        basicSetup,
        search({ createPanel: (view) => new SearchPanel(view), top: true }),
        CodeEditor.theme,
        CodeEditor.highlights,
        CodeEditor.language(path),
        EditorState.tabSize.of(4),
        EditorState.changeFilter.of((transaction) => {
          if (
            transaction.newDoc.length * 3 <= CodeEditor.editableBytes ||
            encoder.encode(transaction.newDoc.toString()).length <= CodeEditor.editableBytes
          )
            return true;
          this.notify('This file is too large to edit here. Choose a text file smaller than 1 MB.');
          return false;
        }),
        EditorView.contentAttributes.of({ 'aria-label': `Code for ${path}`, spellcheck: 'false' }),
        EditorView.updateListener.of((update) => this.updated(update)),
      ],
    });
  }

  updated(update) {
    if (update.docChanged) {
      try {
        this.project.import([[this.active, encoder.encode(update.state.doc.toString())]]);
        this.states.set(this.active, update.state);
        this.moveLogPoints(update);
        this.onEdit(this.active);
        this.showSize();
      } catch (error) {
        this.notify(error.message + ' Export a backup before continuing.');
      }
    }
    if (update.selectionSet || update.docChanged) this.showCursor();
  }

  // A log point stays with the code of its line, so text that arrives before the line moves it.
  moveLogPoints({ startState, state, changes }) {
    this.logPoints.move(this.active, (line) => {
      if (line > startState.doc.lines) return line;
      return state.doc.lineAt(changes.mapPos(startState.doc.line(line).from, 1)).number;
    });
  }

  open(path, switchPane = true) {
    if (!this.project.files.has(path)) return;
    this.keepState();
    this.active = path;
    $('#empty-editor').hidden = true;
    $('#editor-status').hidden = false;
    $('#close-file').disabled = false;
    $('#active-file').textContent = path;
    $('#language-label').textContent = path.split('.').pop().toUpperCase();
    this.releaseAsset();

    const text = this.isTextFile(path);
    $('#code-editor').hidden = !text;
    $('#asset-preview').hidden = text;
    if (text) {
      const state = this.states.get(path) || this.makeState(path);
      if (this.view) this.view.setState(state);
      else this.view = new EditorView({ state, parent: $('#code-editor') });
      this.showCursor();
    } else this.showAsset(path);

    this.showSize();
    this.onChange();
    if (switchPane) this.workspace.show('code');
  }

  showAsset(path) {
    const preview = $('#asset-preview');
    preview.replaceChildren();
    const mime = CodeEditor.images[path.split('.').pop().toLowerCase()];
    this.assetUrl = URL.createObjectURL(
      new Blob([this.project.files.get(path)], { type: mime || 'application/octet-stream' }),
    );
    if (mime) {
      const image = document.createElement('img');
      image.src = this.assetUrl;
      image.alt = path;
      preview.append(image);
    }
    const label = document.createElement('p');
    label.textContent = isText(path) ? 'This file is too large to edit here (1 MB limit).' : path;
    const download = document.createElement('a');
    download.href = this.assetUrl;
    download.download = path.split('/').pop();
    download.className = 'pg-button';
    download.textContent = 'Download file';
    preview.append(label, download);
  }

  keepState() {
    if (this.active && this.view && !$('#code-editor').hidden) this.states.set(this.active, this.view.state);
  }

  releaseAsset() {
    if (this.assetUrl) URL.revokeObjectURL(this.assetUrl);
    this.assetUrl = undefined;
  }

  // Closing a file keeps its contents and its editing state.
  close() {
    this.keepState();
    this.view?.destroy();
    this.view = undefined;
    this.releaseAsset();
    this.active = '';
    $('#active-file').textContent = 'No file open';
    $('#language-label').textContent = '';
    $('#code-editor').hidden = true;
    $('#asset-preview').hidden = true;
    $('#empty-editor').hidden = false;
    $('#editor-status').hidden = true;
    $('#close-file').disabled = true;
    $('#dirty-mark').hidden = true;
    this.onChange();
  }

  showCursor() {
    if (!this.view) return;
    const head = this.view.state.selection.main.head;
    const line = this.view.state.doc.lineAt(head);
    $('#cursor-position').textContent = `Ln ${line.number}, Col ${head - line.from + 1}`;
    this.onCursor(this.active, line.number);
  }

  showSize() {
    $('#file-size').textContent =
      ` · ${((this.project.files.get(this.active)?.length || 0) / 1024).toFixed(1)} KB`;
  }

  line(number) {
    const doc = this.view.state.doc;
    return doc.line(Math.max(1, Math.min(Number(number) || 1, doc.lines)));
  }

  // Opens a file of the project at a line, such as the line of an error.
  reveal(path, number) {
    if (!this.project.files.has(path)) return;
    this.open(path);
    if (!this.view || !this.isTextFile(path)) return;
    const line = this.line(number);
    this.view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
    });
    this.view.focus();
  }

  markError(path, number, message) {
    if (path !== this.active || !this.view || !this.isTextFile(path)) return;
    const line = this.line(number);
    this.view.dispatch(
      setDiagnostics(this.view.state, [{ from: line.from, to: line.to, severity: 'error', message }]),
    );
  }

  clearErrors() {
    if (this.view) this.view.dispatch(setDiagnostics(this.view.state, []));
  }
}
