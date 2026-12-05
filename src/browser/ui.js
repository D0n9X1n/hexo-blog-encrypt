'use strict';

// Wires the encrypted-post UI: form submit (Enter + click both fire),
// `aria-busy` during async derivation, and an inline `[role="alert"]` for
// errors (NO `alert()` calls). Every lookup is scoped to one post's wrapper,
// so several encrypted posts can share a page even when their themes repeat
// the same element ids.

function findForm(el) {
  return el.querySelector('#hbeForm,.hbe-form,form');
}

function findInput(el) {
  return el.querySelector('#hbePass,.hbe-input-field,input[type="password"]');
}

// Keep the <label for> / <input id> pair unique per wrapper. The first post
// keeps `hbePass` (themes and user CSS may target it); later duplicates are
// renamed and their own label is re-pointed.
let idCounter = 0;
function ensureUniqueId(el, input) {
  if (!input) return;
  const oldId = input.id;
  if (oldId && document.getElementById(oldId) === input) return;
  let newId;
  do {
    newId = (oldId || 'hbePass') + '-' + (++idCounter);
  } while (document.getElementById(newId));
  const labels = el.querySelectorAll('label');
  for (let i = 0; i < labels.length; i++) {
    if (oldId && labels[i].htmlFor === oldId) labels[i].htmlFor = newId;
  }
  input.id = newId;
}

function setBusy(form, input, busy) {
  if (form) {
    const state = busy ? 'true' : 'false';
    form.setAttribute('aria-busy', state);
    const button = form.querySelector('.hbe-button');
    if (button) {
      button.setAttribute('aria-busy', state);
      button.disabled = !!busy;
    }
  }
  if (input) input.disabled = !!busy;
}

// Themes style the "has a value" state via `.hbe-input--filled` on the
// `.hbe-input` wrapper (some hide an unfocused, empty field). Keep it in sync
// on load (browser autofill / restored form state) and on every edit.
function trackFilled(input) {
  if (!input) return;
  const defaults = { autocomplete: 'current-password', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' };
  for (const name of Object.keys(defaults)) {
    if (!input.hasAttribute(name)) input.setAttribute(name, defaults[name]);
  }
  const box = input.closest('.hbe-input') || input.parentNode;
  const sync = () => box.classList.toggle('hbe-input--filled', !!input.value);
  for (const event of ['input', 'change']) input.addEventListener(event, sync);
  // A native reset changes value after dispatch and fires no input/change.
  if (input.form) input.form.addEventListener('reset', () => setTimeout(sync));
  sync();
}

// After a failed attempt, put the caret back with the old value selected so
// the reader can retype immediately.
function refocus(input) {
  if (!input) return;
  input.focus();
  input.select();
}

function showError(el, message) {
  let alert = el.querySelector('[role="alert"]');
  if (!alert) {
    alert = document.createElement('div');
    alert.setAttribute('role', 'alert');
    alert.className = 'hbe hbe-error';
    const form = findForm(el);
    if (form) form.parentNode.insertBefore(alert, form.nextSibling);
    else el.appendChild(alert);
  }
  alert.textContent = message;
}

function clearError(el) {
  const alert = el.querySelector('[role="alert"]');
  if (alert) alert.textContent = '';
}

function attachSubmit(form, handler) {
  if (!form) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    handler();
  });
}

// "Forget saved key" control, inserted just before a post that was revealed
// with a saved key. Clicking runs `onForget`, then replaces the button with a
// focused status message (so keyboard focus is not lost).
function addForgetButton(decrypted, labels, onForget) {
  const box = document.createElement('div');
  box.className = 'hbe hbe-forget';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hbe hbe-forget-button';
  button.textContent = labels.forget;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  button.addEventListener('click', async () => {
    button.disabled = true;
    if (!await onForget()) {
      button.disabled = false;
      button.focus();
      return;
    }
    box.removeChild(button);
    status.textContent = labels.forgotten;
    status.focus();
  });
  box.appendChild(button);
  box.appendChild(status);
  decrypted.parentNode.insertBefore(box, decrypted);
}

module.exports = {
  findForm,
  findInput,
  ensureUniqueId,
  setBusy,
  trackFilled,
  refocus,
  showError,
  clearError,
  attachSubmit,
  addForgetButton,
};
