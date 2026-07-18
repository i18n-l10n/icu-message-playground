/**
 * app.js — wires the ICU engine into the playground UI. Framework-free.
 * Everything runs locally in the browser; there is no network access at all.
 */
import { parse, format, ICUError } from './icu.js';
import { PRESETS } from './presets.js';

/** Locales offered in the picker — chosen for CLDR plural/format variety. */
const LOCALES = [
  { tag: 'en', name: 'English' },
  { tag: 'fr', name: 'French' },
  { tag: 'de', name: 'German' },
  { tag: 'ar', name: 'Arabic (RTL)' },
  { tag: 'pl', name: 'Polish' },
  { tag: 'ru', name: 'Russian' },
  { tag: 'ja', name: 'Japanese' },
  { tag: 'cs', name: 'Czech' },
];

const RTL = new Set(['ar', 'he', 'fa', 'ur']);
const BASE_LOCALE = 'en';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const k of kids) node.append(k);
  return node;
};

const messageEl = $('#message');
const argsEl = $('#args');
const localeListEl = $('#locale-list');
const resultsEl = $('#results');
const presetsEl = $('#presets');

// --- locale checkboxes -----------------------------------------------------
function buildLocalePicker() {
  for (const { tag, name } of LOCALES) {
    const input = el('input', { type: 'checkbox', value: tag });
    input.checked = ['en', 'fr', 'pl', 'ar'].includes(tag);
    input.addEventListener('change', render);
    const label = el(
      'label',
      {},
      input,
      el('span', {}, tag),
      el('span', { className: 'lang' }, name),
    );
    localeListEl.append(label);
  }
}

function selectedLocales() {
  return [...localeListEl.querySelectorAll('input:checked')].map((i) => i.value);
}

// --- presets ---------------------------------------------------------------
function buildPresets() {
  presetsEl.append(el('span', { className: 'lead' }, 'Examples:'));
  for (const preset of PRESETS) {
    const btn = el('button', { className: 'preset-btn', type: 'button' }, preset.label);
    btn.title = preset.note;
    btn.addEventListener('click', () => loadPreset(preset));
    presetsEl.append(btn);
  }
}

function loadPreset(preset) {
  messageEl.value = preset.message;
  argsEl.value = JSON.stringify(preset.args, null, 2);
  for (const input of localeListEl.querySelectorAll('input')) {
    input.checked = preset.locales.includes(input.value);
  }
  render();
}

// --- argument parsing ------------------------------------------------------
function readArgs() {
  const raw = argsEl.value.trim();
  if (!raw) return { ok: true, value: {} };
  try {
    const value = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: 'Arguments must be a JSON object, e.g. { "count": 3 }' };
    }
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: `Invalid JSON in arguments: ${e.message}` };
  }
}

// --- rendering -------------------------------------------------------------
function render() {
  resultsEl.replaceChildren();

  const pattern = messageEl.value;
  const argsResult = readArgs();

  if (!argsResult.ok) {
    resultsEl.append(errorBox('Argument error', argsResult.error));
    return;
  }

  const locales = selectedLocales();
  if (locales.length === 0) {
    resultsEl.append(el('p', { className: 'empty' }, 'Select at least one locale to preview.'));
    return;
  }

  // Parse once; a syntax error is shared across every locale.
  let ast;
  try {
    ast = parse(pattern);
  } catch (e) {
    resultsEl.append(parseErrorBox(e, pattern));
    return;
  }

  for (const tag of locales) {
    resultsEl.append(resultRow(tag, ast, argsResult.value));
  }
}

function resultRow(tag, ast, args) {
  const meta = LOCALES.find((l) => l.tag === tag);
  const isBase = tag === BASE_LOCALE;
  const dir = RTL.has(tag) ? 'rtl' : 'ltr';

  const row = el('div', { className: 'result' + (isBase ? ' base' : '') });
  row.setAttribute('dir', dir);

  const head = el(
    'div',
    { className: 'rhead' },
    el('span', { className: 'tag' }, tag + (isBase ? '  (base)' : '')),
    el('span', { className: 'langname' }, (meta ? meta.name : '') + (dir === 'rtl' ? ' • RTL' : '')),
  );
  head.setAttribute('dir', 'ltr');
  row.append(head);

  try {
    const out = format(ast, args, tag);
    const outEl = el('div', { className: 'out' });
    outEl.textContent = out === '' ? '(empty string)' : out;
    if (out === '') outEl.classList.add('empty');
    row.append(outEl);
  } catch (e) {
    const msg = e instanceof ICUError ? e.reason : e.message;
    row.append(el('div', { className: 'error-caret' }, '⚠ ' + msg));
  }
  return row;
}

// --- error UI --------------------------------------------------------------
function errorBox(title, message) {
  return el(
    'div',
    { className: 'error-box' },
    el('strong', {}, title + ': '),
    document.createTextNode(message),
  );
}

/** Show a parse error with a caret pointing at the offending character. */
function parseErrorBox(err, pattern) {
  const box = el('div', { className: 'error-box' });
  box.append(el('strong', {}, 'Syntax error: '), document.createTextNode(err.reason || err.message));

  if (err instanceof ICUError && typeof err.offset === 'number') {
    // Show the line containing the offset with a caret underneath it.
    const upto = pattern.slice(0, err.offset);
    const lineStart = upto.lastIndexOf('\n') + 1;
    const lineEndRel = pattern.indexOf('\n', err.offset);
    const lineEnd = lineEndRel === -1 ? pattern.length : lineEndRel;
    const line = pattern.slice(lineStart, lineEnd);
    const col = err.offset - lineStart;

    const caretLine = ' '.repeat(col) + '^';
    const pre = el('div', { className: 'error-caret' });
    pre.append(
      document.createTextNode(line + '\n'),
      el('span', { className: 'caret' }, caretLine),
    );
    box.append(pre);
  }
  return box;
}

// --- theme toggle ----------------------------------------------------------
function setupTheme() {
  const root = document.documentElement;
  const btn = $('#theme-toggle');
  const apply = (mode) => {
    root.setAttribute('data-theme', mode);
    btn.textContent = mode === 'dark' ? '☀ Light' : '☾ Dark';
    btn.setAttribute('aria-pressed', String(mode === 'dark'));
  };
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  apply(prefersDark ? 'dark' : 'light');
  btn.addEventListener('click', () => {
    apply(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
}

// --- boot ------------------------------------------------------------------
buildLocalePicker();
buildPresets();
setupTheme();
messageEl.addEventListener('input', render);
argsEl.addEventListener('input', render);
loadPreset(PRESETS[1]); // open on the Polish-plurals example
