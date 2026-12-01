// Accessibility guard: these tests fail when someone adds an unlabeled control, a clickable <div>, an icon-only button
// without a name, or a dialog without proper labelling. (The fixes themselves are CHG-021.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..', '..');
const SRC = path.join(root, 'src');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : /\.jsx$/.test(e.name) ? [full] : [];
  });
}
const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f).replace(/\\/g, '/'), src: fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));

/** index just after the '>' that closes the JSX opening tag that starts at `start` (braces and quotes aware) */
function tagEnd(s, start) {
  let depth = 0; let quote = null;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote && s[i - 1] !== '\\') quote = null; }
    else if ((c === '"' || c === "'") && depth === 0) quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0 && s[i - 1] !== '=') return i + 1;
  }
  throw new Error('unterminated JSX tag');
}
const lineOf = (s, idx) => s.slice(0, idx).split('\n').length;

test('the accessibility lint (npm run lint:a11y) reports nothing', async () => {
  const { ESLint } = require('eslint');
  const eslint = new ESLint({ cwd: root, overrideConfigFile: path.join(root, 'eslint.a11y.config.mjs') });
  const results = await eslint.lintFiles(['src']);
  const problems = results.flatMap((r) => r.messages.map((m) => `${path.relative(root, r.filePath).replace(/\\/g, '/')}:${m.line} ${m.ruleId}: ${m.message}`));
  assert.deepEqual(problems, [], '\n' + problems.join('\n'));
});

test('every icon-only button has an accessible name (aria-label / aria-labelledby / text)', () => {
  const offenders = [];
  for (const { rel, src } of files) {
    for (const m of src.matchAll(/<button\b/g)) {
      const oe = tagEnd(src, m.index);
      const opening = src.slice(m.index, oe);
      if (opening.endsWith('/>')) continue;
      const inner = src.slice(oe, src.indexOf('</button>', oe));
      const text = inner.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/<[A-Za-z][^<>]*?\/>/g, '').replace(/<\/?[A-Za-z][^<>]*>/g, '');
      if (/[A-Za-z0-9₹]/.test(text) || /aria-label(ledby)?=/.test(opening)) continue;
      offenders.push(`${rel}:${lineOf(src, m.index)}`);
    }
  }
  assert.deepEqual(offenders, [], 'icon-only buttons without a name:\n' + offenders.join('\n'));
});

test('every form control has an accessible name (label, aria-label, or a wrapping label)', () => {
  const CONTROL = /<(input|textarea|select|WholeNumberInput|RateInput|DateInput|SelectDropdown|SearchableDropdown)\b/g;
  const offenders = [];
  for (const { rel, src } of files) {
    if (rel.startsWith('components/') && /^(DateInput|SearchableDropdown|SelectDropdown|WholeNumberInput|RateInput)\.jsx$/.test(path.basename(rel))) continue; // the reusable controls themselves
    const htmlFor = new Set([...src.matchAll(/htmlFor="([^"]+)"/g)].map((m) => m[1]));
    for (const m of src.matchAll(CONTROL)) {
      const tag = src.slice(m.index, tagEnd(src, m.index));
      if (/type="hidden"/.test(tag) || /aria-label(ledby)?=/.test(tag)) continue;
      if ((m[1] === 'SelectDropdown' || m[1] === 'SearchableDropdown') && /\slabel=/.test(tag)) continue;
      const id = /\sid="([^"]+)"/.exec(tag);
      if (id && htmlFor.has(id[1])) continue;
      const before = src.slice(Math.max(0, m.index - 600), m.index);
      if (before.lastIndexOf('<label') > before.lastIndexOf('</label>')) continue;      // wrapped by its label
      offenders.push(`${rel}:${lineOf(src, m.index)} <${m[1]}>`);
    }
  }
  assert.deepEqual(offenders, [], 'controls without a name:\n' + offenders.join('\n'));
});

test('every <label htmlFor> points at an id that exists, and ids are unique within a screen', () => {
  const problems = [];
  for (const { rel, src } of files) {
    const ids = [...src.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const seen = new Set();
    for (const id of ids) { if (seen.has(id)) problems.push(`${rel}: duplicate id "${id}"`); seen.add(id); }
    for (const m of src.matchAll(/htmlFor="([^"]+)"/g)) if (!seen.has(m[1])) problems.push(`${rel}: htmlFor="${m[1]}" has no matching id`);
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every dialog is a labelled modal: role="dialog" + aria-modal + a name; the backdrop is just a presentation layer', () => {
  const problems = [];
  for (const { rel, src } of files) {
    for (const m of src.matchAll(/<div\b[^>]*?role="(alert)?dialog"/g)) {
      const start = src.lastIndexOf('<div', m.index + m[0].length);
      const tag = src.slice(start, tagEnd(src, start));
      if (!/aria-modal="true"/.test(tag)) problems.push(`${rel}:${lineOf(src, start)} dialog without aria-modal`);
      if (!/aria-label(ledby)?=/.test(tag)) problems.push(`${rel}:${lineOf(src, start)} dialog without a name`);
    }
    for (const m of src.matchAll(/fixed inset-0/g)) {
      const start = src.lastIndexOf('<div', m.index);
      const tag = src.slice(start, tagEnd(src, start));
      const isBackdropOfDialog = /flex items-center justify-center/.test(tag);
      if (isBackdropOfDialog && !/role="presentation"/.test(tag) && !/role="status"/.test(tag)) problems.push(`${rel}:${lineOf(src, start)} modal backdrop must be role="presentation" (the dialog role belongs on the panel)`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('no positive tabIndex (it hijacks the keyboard order) and no autofocus', () => {
  const problems = [];
  for (const { rel, src } of files) {
    if (/tabIndex=\{[1-9]\d*\}/.test(src)) problems.push(`${rel}: positive tabIndex`);
    if (/\bautoFocus\b/.test(src)) problems.push(`${rel}: autoFocus`);
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('the dialog focus manager is installed once, in the layout', () => {
  const layout = fs.readFileSync(path.join(SRC, 'Layout.jsx'), 'utf8');
  assert.match(layout, /installDialogFocusManager\(\)/);
  assert.ok(fs.existsSync(path.join(SRC, 'utils', 'dialogFocus.js')));
});

test('motion: animations are switched off for people who asked their system to reduce motion', () => {
  assert.match(fs.readFileSync(path.join(SRC, 'index.css'), 'utf8'), /@media \(prefers-reduced-motion: reduce\)/);
});

test('the page declares its language and the window has a title (screen readers)', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<html[^>]*\slang="[a-z-]+"/i, '<html lang="…"> is missing');
  assert.match(html, /<title>[^<]+<\/title>/i, '<title> is missing');
  void pathToFileURL; // (kept for ESM helpers)
});
