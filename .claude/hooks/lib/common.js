'use strict';
// Shared helpers for the harness hooks. Plain Node, no dependencies. Used by every script in .claude/hooks/.
// A hook never throws: on anything unexpected it lets the action through (exit 0) rather than blocking work by accident,
// EXCEPT where it is explicitly "fail closed" (the frozen-migration guard when it cannot read db.js). The two guards are
// additionally wired with onFailure "block" in settings.json, so a crash or timeout of a guard blocks instead of allowing.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Legal stages of a change, in order (see docs/harness/process.md). parked / cancelled are terminal like closed.
const STAGES = ['intake', 'analyzed', 'designed', 'test-planned', 'design-reviewed', 'building', 'built', 'verified', 'qa-done', 'final-reviewed', 'closed'];
const TERMINAL = ['closed', 'parked', 'cancelled'];
const LOWER_KEYS = ['stage', 'waiting_for', 'effort', 'kind'];

/** Read the JSON the harness pipes into a hook. Returns {} when there is none or it is not JSON. */
function readInput() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** The project root: CLAUDE_PROJECT_DIR, else the nearest parent of cwd that holds a .claude folder. */
function projectRoot(input) {
  if (process.env.CLAUDE_PROJECT_DIR) return path.resolve(process.env.CLAUDE_PROJECT_DIR);
  let dir = path.resolve((input && input.cwd) || process.cwd());
  for (let i = 0; i < 12; i++) {
    if (fs.existsSync(path.join(dir, '.claude'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return path.resolve((input && input.cwd) || process.cwd());
}

/**
 * Repo-relative path with forward slashes, or null when the path is outside the repo.
 * Handles the Windows extended-length prefix and maps a worktree under .claude/worktrees/<name>/ back to the repo layout.
 * Use `.toLowerCase()` of the result for rule matching: NTFS paths are case-insensitive.
 */
function relPath(root, p) {
  if (!p) return null;
  const clean = String(p).replace(/^\\\\\?\\/, '').replace(/^\/\/\?\//, '');
  const abs = path.resolve(root, clean);
  const rel = path.relative(root, abs).split(path.sep).join('/');
  if (rel === '' || rel === '..' || rel.startsWith('../') || path.isAbsolute(rel) || /^[a-z]:/i.test(rel)) return null;
  return rel.replace(/^\.claude\/worktrees\/[^/]+\//i, '');
}

/** Front matter reader: `key: value` lines between the first two `---` lines. Strips trailing `# comments` and quotes. */
function frontMatter(text) {
  const out = {};
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  if (lines[0].trim() !== '---') return out;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') break;
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    let v = m[2].trim();
    const q = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(v);
    v = q ? q[2] : v.replace(/\s+#.*$/, '').trim();
    out[m[1]] = LOWER_KEYS.includes(m[1]) ? v.toLowerCase() : v;
  }
  return out;
}

const ISO = /^\d{4}-\d{2}-\d{2}/;
const localDate = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

function readChange(base, id) {
  try {
    const fm = frontMatter(fs.readFileSync(path.join(base, id, 'status.md'), 'utf8'));
    if (!fm.stage) return null;
    return { id, dir: path.join(base, id), fm, stageValid: STAGES.includes(fm.stage) || TERMINAL.includes(fm.stage) };
  } catch { return null; }
}

/**
 * The active change: the one named in .delivery/ACTIVE (written by the conductor), else the open change with the newest
 * valid ISO `updated` date. Terminal stages (closed, parked, cancelled) are not open. `others` = how many other open changes.
 * @returns {{id:string, dir:string, fm:object, stageValid:boolean, others:number}|null}
 */
function openChange(root) {
  const base = path.join(root, '.delivery', 'changes');
  let names = [];
  try { names = fs.readdirSync(base).filter((n) => /^CHG-\d+$/.test(n)); } catch { return null; }
  const open = names.map((n) => readChange(base, n)).filter((c) => c && !TERMINAL.includes(c.fm.stage));
  if (!open.length) return null;
  let active = null;
  try {
    const want = fs.readFileSync(path.join(root, '.delivery', 'ACTIVE'), 'utf8').split(/\r?\n/)[0].trim();
    active = open.find((c) => c.id === want) || null;
  } catch { active = null; }
  if (!active) {
    open.sort((a, b) => (ISO.test(b.fm.updated || '') ? b.fm.updated : '').localeCompare(ISO.test(a.fm.updated || '') ? a.fm.updated : '') || b.id.localeCompare(a.id));
    active = open[0];
  }
  return { ...active, others: open.length - 1 };
}

const normEntry = (s) => s.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

/** Patterns from locked-tests.txt: exact path, directory (trailing /) or glob (* and **). Returns [{raw, re}]. */
function lockedEntries(change) {
  let lines = [];
  try { lines = fs.readFileSync(path.join(change.dir, 'locked-tests.txt'), 'utf8').split(/\r?\n/); } catch { return []; }
  return lines.map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((raw) => {
    const e = normEntry(raw);
    let src;
    if (e.endsWith('/')) src = '^' + e.replace(/[.+^${}()|[\]\\]/g, '\\$&') + '.*';
    // eslint-disable-next-line no-control-regex
    else src = '^' + e.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$';
    return { raw, re: new RegExp(src) };
  });
}
const lockedTests = (change) => lockedEntries(change).map((e) => e.raw);
const normalizeEntry = normEntry;
/** True when the repo-relative path (any case) is covered by the change's locked baseline tests. */
const isLocked = (change, rel) => lockedEntries(change).some((e) => e.re.test(rel.toLowerCase()));

const sha256 = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n')).digest('hex');

/**
 * The frozen part of db.js: from `const MIGRATIONS = [` to the closing `  },` line of migration `max`.
 * Appending a newer migration after it does not change this text. Returns null when it cannot be found (fail closed).
 */
function frozenRegion(text, max) {
  const src = String(text).replace(/\r\n/g, '\n');
  const start = src.indexOf('const MIGRATIONS = [');
  if (start < 0) return null;
  const v = new RegExp('version:\\s*' + max + '\\b').exec(src.slice(start));
  if (!v) return null;
  const from = start + v.index;
  const end = src.indexOf('\n  },', from);
  if (end < 0) return null;
  return src.slice(start, end + 5);
}

/** The helper every shipped migration calls: `function safeAddColumn(` up to its closing brace. null when not found. */
function helperRegion(text) {
  const src = String(text).replace(/\r\n/g, '\n');
  const start = src.indexOf('function safeAddColumn(');
  if (start < 0) return null;
  const end = src.indexOf('\n}\n', start);
  if (end < 0) return null;
  return src.slice(start, end + 3);
}

/** Apply an Edit / MultiEdit / Write tool call to text and return what the file would contain. null = cannot tell. */
function simulate(toolName, toolInput, current) {
  try {
    const lf = (s) => String(s).replace(/\r\n/g, '\n');
    if (toolName === 'Write') return lf(toolInput.content);
    const edits = toolName === 'MultiEdit' ? (toolInput.edits || []) : [toolInput];
    let t = lf(current);
    for (const e of edits) {
      if (!e || typeof e.old_string !== 'string' || typeof e.new_string !== 'string') return null;
      const o = lf(e.old_string); const n = lf(e.new_string);
      if (o === '' || !t.includes(o)) return null;
      t = e.replace_all ? t.split(o).join(n) : t.replace(o, () => n);
    }
    return t;
  } catch { return null; }
}

/** Why code edits are not yet approved for this change (a speed bump: the agent writes decisions.md itself), or null. */
function approvalMissing(change) {
  const fm = change.fm;
  if (fm.effort === 'trivial') return null;
  let need; let label;
  // An approval is a TABLE ROW that starts with a real date: `| 2026-12-28 | G2 | G2 approved: ... |`. Instruction text, examples and
  // "not approved" never count (the template's own example line starts with a backtick, so it cannot match).
  const row = (inner) => new RegExp('^\\|\\s*\\d{4}-\\d{2}-\\d{2}\\s*\\|' + inner, 'im');
  if (fm.kind === 'hotfix') { need = row('[^\\n]*\\bhotfix\\b[^\\n]*\\bgo\\b'); label = 'the owner\'s "hotfix go"'; }
  else if (fm.kind === 'refactor' || fm.effort === 'small') { need = row('[^|\\n]*\\bG1\\b[^|\\n]*\\|[^\\n]*(?<!not )(?<!un)\\bapproved\\b'); label = 'the owner\'s G1 approval'; }
  else { need = row('[^|\\n]*\\bG2\\b[^|\\n]*\\|[^\\n]*(?<!not )(?<!un)\\bapproved\\b'); label = 'the owner\'s G2 approval (design + demo + reviewed test plan)'; }
  let text = '';
  try { text = fs.readFileSync(path.join(change.dir, 'decisions.md'), 'utf8'); } catch { text = ''; }
  return need.test(text) ? null : `${label} is not recorded in ${change.id}/decisions.md`;
}

/** True while the owner's dated maintenance marker for harness work is on (first line = today's date). */
function maintenanceOn(root) {
  try { return fs.readFileSync(path.join(root, '.delivery', 'MAINTENANCE'), 'utf8').split(/\r?\n/)[0].trim() === localDate(); } catch { return false; }
}

/** Block the tool call. The message goes back to the agent (exit code 2). */
function deny(message) {
  process.stderr.write(String(message).trim() + '\n');
  process.exit(2);
}

/** Ask the human to confirm (PreToolUse permission decision). */
function ask(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: String(reason) },
  }) + '\n');
  process.exit(0);
}

/** Add a note to the agent's context after a tool call (PostToolUse / PostToolUseFailure). */
function note(eventName, text) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: eventName, additionalContext: String(text) } }) + '\n');
  process.exit(0);
}

const FROZEN_FILE = path.join(__dirname, '..', 'frozen.json');

module.exports = {
  STAGES, TERMINAL, readInput, projectRoot, relPath, frontMatter, localDate, openChange, lockedTests, lockedEntries, normalizeEntry, isLocked, sha256,
  frozenRegion, helperRegion, simulate, approvalMissing, maintenanceOn, deny, ask, note, FROZEN_FILE,
};
