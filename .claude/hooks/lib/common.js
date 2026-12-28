'use strict';
// Shared helpers for the harness hooks. Plain Node, no dependencies. Used by every script in .claude/hooks/.
// A hook never throws: on anything unexpected it lets the action through (exit 0) rather than blocking work by accident,
// EXCEPT in the places that are explicitly "fail closed" (the frozen-migration guard cannot read db.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Read the JSON the harness pipes into a hook. Returns {} when there is none or it is not JSON. */
function readInput() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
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

/** Repo-relative path with forward slashes, or null when the path is outside the repo. */
function relPath(root, p) {
  if (!p) return null;
  const abs = path.resolve(root, String(p));
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

/** Minimal front matter reader: the `key: value` lines between the first two `---` lines. */
function frontMatter(text) {
  const out = {};
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines[0].trim() !== '---') return out;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') break;
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

/**
 * The open change: the newest .delivery/changes/CHG-nnn whose status.md has a stage other than `closed`.
 * @returns {{id:string, dir:string, fm:object}|null}
 */
function openChange(root) {
  const base = path.join(root, '.delivery', 'changes');
  let names = [];
  try { names = fs.readdirSync(base).filter((n) => /^CHG-\d+$/.test(n)); } catch (e) { return null; }
  const open = [];
  for (const n of names) {
    try {
      const fm = frontMatter(fs.readFileSync(path.join(base, n, 'status.md'), 'utf8'));
      if (fm.stage && fm.stage !== 'closed') open.push({ id: n, dir: path.join(base, n), fm });
    } catch (e) { /* a change folder without status.md is ignored */ }
  }
  if (!open.length) return null;
  open.sort((a, b) => String(b.fm.updated || '').localeCompare(String(a.fm.updated || '')) || b.id.localeCompare(a.id));
  return open[0];
}

/** Paths listed in the change's locked-tests.txt (one repo-relative path per line, # = comment). */
function lockedTests(change) {
  try {
    return fs.readFileSync(path.join(change.dir, 'locked-tests.txt'), 'utf8')
      .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
      .map((l) => l.replace(/\\/g, '/'));
  } catch (e) { return []; }
}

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

/** Apply an Edit / MultiEdit / Write tool call to text and return what the file would contain. null = cannot tell. */
function simulate(toolName, toolInput, current) {
  try {
    if (toolName === 'Write') return String(toolInput.content);
    const edits = toolName === 'MultiEdit' ? (toolInput.edits || []) : [toolInput];
    let t = current;
    for (const e of edits) {
      if (!e || typeof e.old_string !== 'string' || typeof e.new_string !== 'string') return null;
      if (e.old_string === '') return null;
      if (!t.includes(e.old_string)) return null;
      t = e.replace_all ? t.split(e.old_string).join(e.new_string) : t.replace(e.old_string, () => e.new_string);
    }
    return t;
  } catch (err) { return null; }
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

/** Add a note to the agent's context after a tool call (PostToolUse). */
function note(eventName, text) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: eventName, additionalContext: String(text) } }) + '\n');
  process.exit(0);
}

const FROZEN_FILE = path.join(__dirname, '..', 'frozen.json');

module.exports = {
  readInput, projectRoot, relPath, frontMatter, openChange, lockedTests, sha256, frozenRegion, simulate,
  deny, ask, note, FROZEN_FILE,
};
