// The one dialog that asks for a confirmation or a name. A name is checked inside the dialog, so
// the person corrects it there.
export class ActionDialog {
  constructor(notices) {
    this.notices = notices;
    this.dialog = document.querySelector('#action-dialog');
    this.input = document.querySelector('#path-input');
    this.label = document.querySelector('#path-label');
    this.error = document.querySelector('#dialog-error');
    this.resolve = undefined;
    this.validate = undefined;

    document.querySelector('#action-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.submit();
    });
    document.querySelector('#dialog-cancel').addEventListener('click', () => this.finish(null));
    this.dialog.addEventListener('close', () => {
      if (this.dialog.open) return;
      const resolve = this.resolve;
      this.resolve = undefined;
      this.validate = undefined;
      this.dialog.returnValue = '';
      resolve?.(null);
    });
    this.input.addEventListener('input', () => {
      this.error.textContent = '';
      this.input.removeAttribute('aria-invalid');
    });
  }

  // Answers the name, `true` for a confirmation, or `null` when the person cancels.
  ask(title, description, value, submit = 'Save', validate) {
    if (this.resolve) return Promise.resolve(null);
    this.notices.clear();
    this.validate = validate;
    this.input.removeAttribute('aria-invalid');
    document.querySelector('#dialog-title').textContent = title;
    document.querySelector('#dialog-description').textContent = description;
    this.input.hidden = this.label.hidden = value === null;
    this.input.required = value !== null;
    this.input.value = value || '';
    document.querySelector('#dialog-submit').textContent = submit;
    this.error.textContent = '';
    this.dialog.showModal();
    if (value !== null) {
      this.input.focus();
      this.input.select();
    }
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  submit() {
    const value = this.input.hidden ? true : this.input.value;
    try {
      this.validate?.(value);
      this.finish(value);
    } catch (error) {
      this.error.textContent = error.message;
      this.input.setAttribute('aria-invalid', 'true');
      this.input.focus();
    }
  }

  finish(value) {
    const resolve = this.resolve;
    this.resolve = undefined;
    this.dialog.close();
    resolve?.(value);
  }
}
