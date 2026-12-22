// The tree of files and folders, a keyboard tree with one tab stop that keeps the focus on the
// row it had when the tree draws again.
export class FileTree {
  constructor({ onOpen, onRename }) {
    this.onOpen = onOpen;
    this.onRename = onRename;
    this.element = document.querySelector('#file-tree');
    this.project = null;
    this.selected = '';
    this.active = '';
    this.collapsed = new Set();
    this.element.addEventListener('keydown', (event) => this.key(event));
  }

  use(project) {
    this.project = project;
  }

  // The folder that new and imported items go into: the selected folder, or the folder of the
  // selected file.
  selectedFolder() {
    return this.project.folders.has(this.selected)
      ? this.selected
      : this.selected.split('/').slice(0, -1).join('/');
  }

  icon(id) {
    return document.querySelector(id).content.cloneNode(true);
  }

  render() {
    const focused = this.element.contains(document.activeElement)
      ? document.activeElement?.dataset.path
      : null;
    this.element.replaceChildren();
    this.branch('', this.element, 0);

    const buttons = this.visibleButtons();
    for (const button of buttons)
      button.tabIndex = button.dataset.path === (focused || this.selected) ? 0 : -1;
    if (!buttons.some((button) => button.tabIndex === 0) && buttons[0]) buttons[0].tabIndex = 0;
    if (focused) buttons.find((button) => button.dataset.path === focused)?.focus();
    document.querySelector('#rename-item').disabled = document.querySelector('#delete-item').disabled =
      !this.project.has(this.selected);
  }

  branch(parent, target, depth) {
    const entries = [...this.project.folders]
      .map((path) => [path, true])
      .concat([...this.project.files.keys()].map((path) => [path, false]))
      .filter(([path]) => path.split('/').slice(0, -1).join('/') === parent)
      .sort(([a, aFolder], [b, bFolder]) => Number(bFolder) - Number(aFolder) || a.localeCompare(b));
    for (const [path, folder] of entries) {
      const wrapper = document.createElement('div');
      wrapper.setAttribute('role', 'none');
      wrapper.append(this.row(path, folder, depth));
      target.append(wrapper);
      if (!folder) continue;
      const group = document.createElement('div');
      group.setAttribute('role', 'group');
      group.hidden = this.collapsed.has(path);
      wrapper.append(group);
      this.branch(path, group, depth + 1);
    }
  }

  row(path, folder, depth) {
    const button = document.createElement('button');
    button.className = 'pg-tree-row';
    button.dataset.path = path;
    button.setAttribute('role', 'treeitem');
    button.setAttribute('aria-level', depth + 1);
    button.setAttribute('aria-selected', String(path === this.selected));
    if (path === this.active) button.setAttribute('aria-current', 'true');
    button.style.paddingLeft = `${(folder ? 6 : 23) + depth * 13}px`;
    if (folder) {
      button.append(this.icon('#chevron-icon'));
      button.setAttribute('aria-expanded', String(!this.collapsed.has(path)));
    }
    button.append(this.icon(folder ? '#folder-icon' : '#file-icon'));
    const name = document.createElement('span');
    name.textContent = path.split('/').pop();
    button.append(name);
    button.title = path;
    button.addEventListener('click', () => this.press(path, folder));
    return button;
  }

  press(path, folder) {
    this.selected = path;
    if (!folder) {
      this.onOpen(path);
      return;
    }
    if (this.collapsed.has(path)) this.collapsed.delete(path);
    else this.collapsed.add(path);
    this.render();
    this.visibleButtons()
      .find((button) => button.dataset.path === path)
      ?.focus();
  }

  visibleButtons() {
    return [...this.element.querySelectorAll('button')].filter((button) => !button.closest('[hidden]'));
  }

  key(event) {
    const buttons = this.visibleButtons();
    const current = document.activeElement;
    const index = buttons.indexOf(current);
    if (index < 0) return;

    const next = {
      ArrowDown: buttons[Math.min(index + 1, buttons.length - 1)],
      ArrowUp: buttons[Math.max(0, index - 1)],
      Home: buttons[0],
      End: buttons.at(-1),
    }[event.key];
    if (next) {
      event.preventDefault();
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
      return;
    }

    if (event.key === 'ArrowRight' && current.getAttribute('aria-expanded') === 'false') {
      event.preventDefault();
      current.click();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (current.getAttribute('aria-expanded') === 'true') current.click();
      else {
        const parent = current.dataset.path.split('/').slice(0, -1).join('/');
        buttons.find((button) => button.dataset.path === parent)?.focus();
      }
    } else if (event.key === 'F2') {
      event.preventDefault();
      this.onRename();
    }
  }
}
