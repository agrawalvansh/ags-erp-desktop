// Every icon the app imports from lucide-react must exist in the INSTALLED version. A missing icon does not break the build — it
// renders as `undefined` and crashes only the screen that uses it. This guard exists for the lucide-react upgrade (0.x -> 1.x renamed or
// removed some old names) and for every later one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', '..', 'src');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(jsx?|mjs)$/.test(d.name) ? [path.join(dir, d.name)] : []));

function importedIcons() {
  const found = new Map();   // icon name -> [files]
  for (const file of walk(src)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g)) {
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        found.set(name, [...(found.get(name) || []), path.relative(src, file)]);
      }
    }
  }
  return found;
}

test('the app imports icons from lucide-react (the guard is not looking at an empty list)', () => {
  const icons = importedIcons();
  assert.ok(icons.size >= 30, `expected the ~45 icons the app uses, found ${icons.size}`);
  assert.ok(icons.has('Printer') && icons.has('Trash2'));
});

test('every imported lucide icon exists in the installed lucide-react', () => {
  const lucide = require('lucide-react');
  const missing = [...importedIcons()].filter(([name]) => !(name in lucide) || lucide[name] === undefined)
    .map(([name, files]) => `${name} (used in ${[...new Set(files)].join(', ')})`);
  assert.deepEqual(missing, [], `icons missing in lucide-react ${require('lucide-react/package.json').version}:\n  ${missing.join('\n  ')}`);
});
