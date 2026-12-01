// ONE date format in the whole app: 23/11/2026 (dd/mm/yyyy), on screens, in the date boxes and in every PDF.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..', '..');
const load = () => import(pathToFileURL(path.join(root, 'src', 'utils', 'dateUtils.js')).href);

test('formatDMY: stored dates, formatted dates, date-times and rubbish', async () => {
  const { formatDMY } = await load();
  assert.equal(formatDMY('2026-11-23'), '23/11/2026');
  assert.equal(formatDMY('2026-01-05'), '05/01/2026');
  assert.equal(formatDMY('23/11/2026'), '23/11/2026', 'already formatted: unchanged');
  assert.equal(formatDMY('2026-11-23T00:00:00'), '23/11/2026');
  assert.equal(formatDMY(new Date(2026, 10, 23, 23, 59).toISOString()), '23/11/2026'.replace('23', String(new Date(2026, 10, 23, 23, 59).getDate()).padStart(2, '0')), 'a date-time shows the LOCAL day');
  assert.equal(formatDMY(''), ''); assert.equal(formatDMY(null), ''); assert.equal(formatDMY(undefined), '');
  assert.equal(formatDMY('not a date'), 'not a date');
});

test('formatDMY: a stored date never moves a day (no time-zone shift)', async () => {
  const { formatDMY } = await load();
  for (const d of ['2026-03-31', '2026-12-31', '2027-01-01', '2028-02-29']) {
    const [y, m, day] = d.split('-');
    assert.equal(formatDMY(d), `${day}/${m}/${y}`);
  }
});

test('formatDMYTime adds the local time to the same date format', async () => {
  const { formatDMYTime } = await load();
  assert.match(formatDMYTime('2026-11-23T10:45:00'), /^23\/11\/2026, 10:45 am$/i);
  assert.equal(formatDMYTime(''), ''); assert.equal(formatDMYTime('junk'), '');
});

test('maskDMY: digits only, slashes inserted, at most 8 digits', async () => {
  const { maskDMY } = await load();
  for (const [typed, shown] of [['', ''], ['2', '2'], ['23', '23'], ['231', '23/1'], ['2311', '23/11'], ['23112', '23/11/2'], ['23112026', '23/11/2026'], ['23/11/2026', '23/11/2026'], ['231120261234', '23/11/2026'], ['2a3-1.1x2026', '23/11/2026'], [null, '']]) {
    assert.equal(maskDMY(typed), shown, JSON.stringify(typed));
  }
});

test('parseDMY: real calendar dates only', async () => {
  const { parseDMY } = await load();
  assert.equal(parseDMY('23/11/2026'), '2026-11-23');
  assert.equal(parseDMY('01/01/1900'), '1900-01-01');
  assert.equal(parseDMY('29/02/2028'), '2028-02-29', 'leap year');
  for (const bad of ['29/02/2027', '31/04/2026', '32/01/2026', '00/01/2026', '10/13/2026', '10/00/2026', '23/11/26', '2026-11-23', '23-11-2026', '', null, '31/02/2026', '01/01/1899', '01/01/2101']) {
    assert.equal(parseDMY(bad), null, String(bad));
  }
});

test('round trip: parse(format(x)) gives x back', async () => {
  const { formatDMY, parseDMY } = await load();
  for (const d of ['2026-11-23', '2024-02-29', '2000-01-01', '2099-12-31']) assert.equal(parseDMY(formatDMY(d)), d);
});

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : /\.(jsx?|cjs)$/.test(e.name) ? [full] : [];
  });
}

test('the whole app uses the one format: no native date box, no private date formatter, no month-name dates', () => {
  const offenders = [];
  for (const file of walk(path.join(root, 'src'))) {
    const rel = path.relative(path.join(root, 'src'), file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    if (rel !== 'components/DateInput.jsx' && /type="date"/.test(src)) offenders.push(`${rel}: native <input type="date"> (use DateInput)`);
    if (/toLocaleDateString/.test(src)) offenders.push(`${rel}: toLocaleDateString (use formatDMY)`);
    if (rel !== 'utils/dateUtils.js' && /const (fmtDate|formatDate|fmtShortDate)\s*=\s*\(/.test(src)) offenders.push(`${rel}: its own date formatter (use formatDMY)`);
    if (/month:\s*'short'/.test(src)) offenders.push(`${rel}: month-name date format`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});
