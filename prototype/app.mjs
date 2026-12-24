/**
 * app.mjs — browser glue for the reference prototype.
 *
 * The state machine lives in engine.mjs and rendering in view.mjs; this file
 * only attaches event delegation and localStorage persistence. No network
 * calls are made from the prototype.
 */
import { createInitialState, applyAction, STATE_VERSION } from './engine.mjs';
import { renderApp } from './view.mjs';

const STORAGE_KEY = 'promota.prototype.v1';
const root = document.getElementById('app');

function validState(candidate) {
  return Boolean(candidate && typeof candidate === 'object'
    && candidate.version === STATE_VERSION
    && typeof candidate.tab === 'string'
    && Array.isArray(candidate.providers));
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (validState(parsed)) return parsed;
  } catch {
    // localStorage unavailable or corrupt: fall back to a clean demo state.
  }
  return createInitialState();
}

let state = loadState();

function saveState() {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

function focusDescriptor(el) {
  if (!el || !el.dataset) return null;
  if (el.dataset.action) return { action: el.dataset.action, value: el.dataset.value || '' };
  if (el.dataset.input) return { input: el.dataset.input };
  return null;
}

function restoreFocus(desc) {
  if (!desc) return;
  let el = null;
  if (desc.action) {
    el = [...root.querySelectorAll('[data-action]')]
      .find((node) => node.dataset.action === desc.action && (node.dataset.value || '') === desc.value);
  } else if (desc.input) {
    el = root.querySelector(`[data-input="${CSS.escape(desc.input)}"]`);
  }
  if (el && !el.disabled) el.focus();
}

function render() {
  const desc = focusDescriptor(document.activeElement);
  root.innerHTML = renderApp(state);
  restoreFocus(desc);
}

function dispatch(action, payload) {
  try {
    state = applyAction(state, action, payload);
  } catch (err) {
    state = structuredClone(state);
    state.notice = { kind: 'error', text: String(err.message || err) };
  }
  saveState();
  render();
}

root.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target || target.disabled) return;
  const payload = {};
  const scope = target.closest('[data-form]');
  if (scope) {
    for (const input of scope.querySelectorAll('[data-input]')) {
      payload[input.dataset.input] = input.value;
    }
  }
  if (target.dataset.value !== undefined) payload.value = target.dataset.value;
  dispatch(target.dataset.action, payload);
});

root.addEventListener('change', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-change-action]') : null;
  if (!target) return;
  dispatch(target.dataset.changeAction, { [target.dataset.input]: target.value });
});

render();
