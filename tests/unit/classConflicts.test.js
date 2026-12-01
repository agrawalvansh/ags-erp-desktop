// A className with two width classes (e.g. "w-40 ... w-[125px]") lets the stylesheet order decide the width, which is
// how the invoice date / time boxes ended up clipped. DateInput lifts every width class onto its wrapper, so check
// every DateInput and time box in src for a second width.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk('src').filter((f) => f.endsWith('.jsx'));
const WIDTH = /(?:^|\s)(?:print:|md:|lg:)?w-(?:\d+(?:\.\d+)?|\[[^\]]+\]|full|auto|fit)(?=\s|$)/g;

test('DateInput and time boxes never carry two plain width classes', () => {
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const tags = src.match(/<(?:DateInput|input)\b[\s\S]*?className="[^"]*"/g) || [];
    for (const t of tags) {
      if (!/<DateInput\b|type="time"/.test(t)) continue;
      const cls = t.match(/className="([^"]*)"/)[1].split(/\s+/).filter((c) => !c.includes(':')).join(' ');
      const widths = cls.match(WIDTH) || [];
      if (widths.length > 1) bad.push(`${f}: ${widths.join(' + ').trim()}`);
    }
  }
  assert.deepEqual(bad, []);
});
